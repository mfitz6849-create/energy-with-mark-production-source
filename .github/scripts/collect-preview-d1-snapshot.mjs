/**
 * Local-only Cloudflare D1 read-token snapshot export for EWM Preview.
 * SELECT only, no customer data or bearer token in stdout, no D1 mutations.
 */
import {mkdir,open,chmod,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {PROTECTED_TABLES,SNAPSHOT_SCHEMA} from './d1-original-row-audit.mjs';
import {EXPECTED_PREVIEW_MIGRATIONS} from '../../functions/preview-readiness-policy.mjs';
import {PREVIEW_DB_UUID} from '../../functions/preview-d1-isolation.mjs';

const ACCOUNT='18cbe0c34116be33f23d7035671333b7';
const DATABASE=PREVIEW_DB_UUID;
const ENDPOINT='https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT+'/d1/database/'+DATABASE+'/query';
const FILES=Object.freeze({before:'before.d1-raw-snapshot.json','after-201':'after-201.d1-raw-snapshot.json','after-409':'after-409.d1-raw-snapshot.json'});
const PAGE=5,MAX_ROWS=15000,MAX_JSON=20_000_000;
const SQL_ID="SELECT value FROM ewm_preview_environment_identity WHERE key='database_id' LIMIT 1";
const SQL_MIGRATIONS='SELECT name FROM d1_migrations ORDER BY id';
const SQL_LEDGER='SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1 LIMIT 1';
const whole=n=>Number.isSafeInteger(n)&&n>=0;

export function isReviewedSelect(sql){
 if([SQL_ID,SQL_MIGRATIONS,SQL_LEDGER].includes(sql))return true;
 for(const table of PROTECTED_TABLES){
  if(sql==='SELECT COUNT(*) AS n FROM '+table)return true;
  // Table-valued PRAGMA is a read-only SELECT; pin identifiers to audited tables.
  if(sql==="SELECT name FROM pragma_table_info('"+table+"') ORDER BY cid")return true;
  const prefix='SELECT * FROM '+table+' ORDER BY rowid LIMIT ';
  if(sql.startsWith(prefix)){
   const match=sql.slice(prefix.length).match(/^([0-9]+) OFFSET ([0-9]+)$/);
   if(match && whole(Number(match[1])) && Number(match[1])>=1 && Number(match[1])<=PAGE && whole(Number(match[2])) && Number(match[2])<=MAX_ROWS)return true;
  }
 }
 return false;
}
export function makeD1ReadClient({token,fetchImpl=fetch}){
 if(typeof token!=='string'||token.length<16)throw Error('A scoped D1 Read-only token is required in EWM_D1_READ_TOKEN.');
 return async sql=>{
  if(!isReviewedSelect(sql))throw Error('Only predefined read-only SQL is permitted.');
  let res,text;
  try{
   res=await fetchImpl(ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({sql}),signal:AbortSignal.timeout(30000),redirect:'error'});
   if(!res.ok)throw Error('Cloudflare returned HTTP '+res.status);
   if(Number(res.headers.get('content-length'))>MAX_JSON)throw Error('D1 read response exceeds limit');
   text=await res.text();
  }catch{throw Error('Cloudflare D1 read unavailable; no private response printed.');}
  if(text.length>MAX_JSON)throw Error('Cloudflare D1 read response exceeds limit.');
  let parsed;
  try{parsed=JSON.parse(text);}catch{throw Error('D1 response was not JSON.');}
  if(parsed?.success!==true || !Array.isArray(parsed.result)||parsed.result.length!==1
    ||parsed.result[0]?.success!==true || !Array.isArray(parsed.result[0].results))throw Error('D1 SELECT not confirmed successful.');
  const item=parsed.result[0];
  if(item.meta?.changed_db===true || (typeof item.meta?.rows_written==='number' && item.meta.rows_written!==0)
    ||(typeof item.meta?.changes==='number' && item.meta.changes!==0))throw Error('Unexpected database mutation signal; stop audit.');
  return {rows:item.results,receipt:{sql,returned:item.results.length,cf_ray:res.headers.get('cf-ray')??null,
   rows_read:item.meta?.rows_read??null,rows_written:item.meta?.rows_written??null}};
 };
}
const tableColumns=async(query,table)=>{
 const r=await query("SELECT name FROM pragma_table_info('"+table+"') ORDER BY cid");
 const cols=r.rows.map(x=>x?.name);
 if(!cols.length||cols.some(c=>typeof c!=='string'||!/^[a-z_][a-z0-9_]*$/.test(c))
   ||new Set(cols).size!==cols.length)throw Error('Unverified table schema for '+table);
 return {columns:cols,receipt:r.receipt};
};
const rowCount=async(query,table)=>{
 const r=await query('SELECT COUNT(*) AS n FROM '+table);
 if(r.rows.length!==1||!whole(r.rows[0]?.n))throw Error('Invalid D1 count in '+table);
 return {count:r.rows[0].n,receipt:r.receipt};
};
const ledger=async query=>{
 const r=await query(SQL_LEDGER),n=r.rows.length===1?r.rows[0].used_bytes:null;
 if(!whole(n))throw Error('D1 storage ledger invalid.');
 return {value:n,receipt:r.receipt};
};
const identity=async query=>{
 const r=await query(SQL_ID);
 if(r.rows.length!==1||r.rows[0].value!==DATABASE)throw Error('Preview D1 identity mismatch.');
 return r.receipt;
};
export async function collectPreviewSnapshot({query,clock=()=>new Date().toISOString()}){
 const receipts=[await identity(query)];
 const migrations=await query(SQL_MIGRATIONS);receipts.push(migrations.receipt);
 const names=migrations.rows.map(r=>r.name);
 if(names.length!==EXPECTED_PREVIEW_MIGRATIONS.length || !names.every((n,i)=>n===EXPECTED_PREVIEW_MIGRATIONS[i]))throw Error('Preview migration sequence not verified.');
 const starting=await ledger(query);receipts.push(starting.receipt);
 const tables={},counts={};
 for(const table of PROTECTED_TABLES){
  const columnRead=await tableColumns(query,table);receipts.push(columnRead.receipt);
  const expectedColumns=columnRead.columns.slice().sort();
  // The file_bytes column must exist in each of the three stored PDF/Bill tables.
  if(['bill_documents','assessment_reports','proposal_documents'].includes(table)
    &&(!columnRead.columns.includes('file_bytes')||!columnRead.columns.includes('byte_size')))
    throw Error('Incomplete binary document schema in '+table);
  const initial=await rowCount(query,table);receipts.push(initial.receipt);
  if(initial.count>MAX_ROWS)throw Error('D1 row limit exceeded; use reviewed offline export.');
  const rows=[];
  for(let offset=0;offset<initial.count;offset+=PAGE){
   const r=await query('SELECT * FROM '+table+' ORDER BY rowid LIMIT '+PAGE+' OFFSET '+offset);
   receipts.push(r.receipt);
   if(r.rows.length!==Math.min(PAGE,initial.count-offset))throw Error('Missing/inconsistent page for '+table);
   for(const row of r.rows){
    if(!row||typeof row!=='object'||Array.isArray(row)||!Object.keys(row).length)throw Error('Incomplete protected row.');
    // A missing field is not a preserved customer row. Verify exact live schema
    // keys, including explicit nulls, for EVERY original row.
    if(JSON.stringify(Object.keys(row).sort())!==JSON.stringify(expectedColumns))
      throw Error('Partial D1 row columns in '+table);
    if(['bill_documents','assessment_reports','proposal_documents'].includes(table)
      &&(!Array.isArray(row.file_bytes)||!Number.isSafeInteger(row.byte_size)
        ||row.file_bytes.length!==row.byte_size
        ||row.file_bytes.some(b=>!Number.isInteger(b)||b<0||b>255)))
      throw Error('Lossy bill or PDF BLOB export in '+table);
    rows.push(row);
   }
  }
  const after=await rowCount(query,table);receipts.push(after.receipt);
  if(after.count!==initial.count||rows.length!==initial.count)throw Error('D1 table changed while exporting: '+table);
  tables[table]=rows;counts[table]=initial.count;
 }
 const final=await ledger(query);receipts.push(final.receipt,await identity(query));
 if(starting.value!==final.value)throw Error('Storage ledger changed during export.');
 return {snapshot:{schema:SNAPSHOT_SCHEMA,source:{database_id:DATABASE,captured_at:clock(),
   complete_read_only_export:true,assessment_storage_used_bytes:final.value,table_row_counts:counts},tables},
  receipts:{database_id:DATABASE,table_counts:counts,query_count:receipts.length,
   query_receipts:receipts,warning:'Read-only REST queries are NOT an atomic snapshot. Quiescent DB and independent source receipts required.'}};
}
export async function savePrivateSnapshot({phase,token,fetchImpl=fetch,root=resolve('audit/private')}){
 if(!Object.hasOwn(FILES,phase))throw Error('Invalid phase.');
 const {snapshot,receipts}=await collectPreviewSnapshot({query:makeD1ReadClient({token,fetchImpl})});
 await mkdir(root,{recursive:true,mode:0o700});await chmod(root,0o700);
 const destination=join(root,FILES[phase]);
 const pathReceipt=destination.replace(/\.json$/,'.read-receipts.json');
 // Reserve BOTH exclusive paths before writing any private data. If one file
 // cannot be created or written, only the new files are cleaned up, never
 // silently leaving a valid-looking snapshot without its source receipts.
 let main,receiptFile,createdMain=false,createdReceipt=false;
 try{
  main=await open(destination,'wx',0o600);createdMain=true;
  receiptFile=await open(pathReceipt,'wx',0o600);createdReceipt=true;
  await main.writeFile(JSON.stringify(snapshot));
  await receiptFile.writeFile(JSON.stringify(receipts));
 }catch(error){
  await Promise.allSettled([main?.close(),receiptFile?.close()]);
  if(createdMain)await unlink(destination).catch(()=>{});
  if(createdReceipt)await unlink(pathReceipt).catch(()=>{});
  throw error;
 }finally{
  await Promise.allSettled([main?.close(),receiptFile?.close()]);
 }
 return {phase,protected_tables:Object.keys(snapshot.tables).length,queries:receipts.query_count};
}
async function run(){
 const arg=process.argv.slice(2);
 if(arg.length!==1||!/^--phase=(before|after-201|after-409)$/.test(arg[0]))throw Error('Usage: --phase=before|after-201|after-409');
 const result=await savePrivateSnapshot({phase:arg[0].slice(8),token:process.env.EWM_D1_READ_TOKEN});
 console.log('D1 read-only snapshot saved privately: phase='+result.phase+', protected tables='+result.protected_tables+', read queries='+result.queries+'. No customer records printed.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 run().catch(()=>{console.error('Private D1 export failed closed; no data or credentials printed.');process.exitCode=1;});
}
