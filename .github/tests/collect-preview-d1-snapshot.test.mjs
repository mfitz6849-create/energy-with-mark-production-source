import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,stat,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {PROTECTED_TABLES,SNAPSHOT_SCHEMA,compareProtectedD1Rows} from "../scripts/d1-original-row-audit.mjs";
import {isReviewedSelect,makeD1ReadClient,collectPreviewSnapshot,savePrivateSnapshot} from "../scripts/collect-preview-d1-snapshot.mjs";
import {EXPECTED_PREVIEW_MIGRATIONS} from "../../functions/preview-readiness-policy.mjs";
import {PREVIEW_DB_UUID} from "../../functions/preview-d1-isolation.mjs";

const secret="not-a-real-cloudflare-token-for-test";
const specimen=()=>Object.fromEntries(PROTECTED_TABLES.map(name=>[name,[]]));
function fake({rows=specimen(),id=PREVIEW_DB_UUID,missingMigration=false,
  badBlob=false,partial=false,mutated=false,changeCounts=false,ledger=100}={}){
 const queries=[];
 let countCalls=0;
 const mock=async (url,options)=>{
  assert.equal(options.method,"POST");
  assert.equal(options.headers.Authorization,"Bearer "+secret);
  assert.match(url,/\/accounts\/18cbe0c34116be33f23d7035671333b7\/d1\/database\/8ba3fbec-45bf-4944-be51-ad9df301dd1d\/query$/);
  const {sql}=JSON.parse(options.body);
  assert.equal(isReviewedSelect(sql),true);
  queries.push(sql);
  let result;
  if(sql.includes("ewm_preview_environment_identity"))result=[{value:id}];
  else if(sql.includes("d1_migrations"))result=EXPECTED_PREVIEW_MIGRATIONS.slice(0,missingMigration?-1:undefined).map(name=>({name}));
  else if(sql.includes("assessment_report_storage_usage"))result=[{used_bytes:ledger}];
  else if(sql.startsWith("SELECT name FROM pragma_table_info('")){
   const table=sql.match(/^SELECT name FROM pragma_table_info\('([a-z_]+)'\) ORDER BY cid$/)?.[1];
   assert.ok(table && PROTECTED_TABLES.includes(table));
   const actual=rows[table].length ? Object.keys(rows[table][0]) : ["id"];
   const required=["bill_documents","assessment_reports","proposal_documents"].includes(table)
     ? ["id","byte_size","file_bytes"] : ["id"];
   result=[...new Set([...actual,...required])].map(name=>({name}));
  }
  else if(sql.startsWith("SELECT COUNT(*) AS n FROM ")){
   const table=sql.slice("SELECT COUNT(*) AS n FROM ".length);
   countCalls++;
   result=[{n:rows[table].length+(changeCounts && countCalls>PROTECTED_TABLES.length?1:0)}];
  }else{
   const match=sql.match(/^SELECT \* FROM ([a-z_]+) ORDER BY rowid LIMIT ([0-9]+) OFFSET ([0-9]+)$/);
   assert.ok(match,"Only approved complete-table SELECT pages are allowed");
   result=rows[match[1]].slice(Number(match[3]),Number(match[3])+Number(match[2]));
   if(partial&&result.length)result=[];
   if(badBlob&&match[1]==="assessment_reports")result=result.map(r=>({...r,file_bytes:"lossy"}));
  }
  const data={success:true,result:[{success:true,results:result,meta:{changed_db:mutated,rows_written:mutated?1:0,changes:0}}]};
  return new Response(JSON.stringify(data),{headers:{"cf-ray":"fictional-ray"}});
 };
 return {fetchImpl:mock,queries};
}
test("collector rejects SQL writes, caller-selected SQL, and injection; only pinned Preview D1",async()=>{
 for(const sql of ["DELETE FROM people","UPDATE people SET email='x'","PRAGMA table_info(people)",
   "SELECT * FROM people","SELECT * FROM people; DROP TABLE people","SELECT * FROM people ORDER BY rowid LIMIT 999 OFFSET 0",
   "SELECT * FROM people ORDER BY rowid LIMIT 5 OFFSET 0; DELETE FROM people"])assert.equal(isReviewedSelect(sql),false,sql);
 assert.equal(isReviewedSelect("SELECT COUNT(*) AS n FROM enquiries"),true);
 assert.equal(isReviewedSelect("SELECT name FROM pragma_table_info('bill_documents') ORDER BY cid"),true);
 assert.equal(isReviewedSelect("SELECT name FROM pragma_table_info('unapproved_table') ORDER BY cid"),false);
 assert.equal(isReviewedSelect("SELECT * FROM enquiries ORDER BY rowid LIMIT 5 OFFSET 0"),true);
 const {fetchImpl}=fake();
 const client=makeD1ReadClient({token:secret,fetchImpl});
 await assert.rejects(()=>client("DELETE FROM people"),/predefined read-only/);
 assert.throws(()=>makeD1ReadClient({token:"missing",fetchImpl}),/D1 Read-only token/);
});
test("collector reads all 12 tables, validates identity/migrations, keeps private rows only in snapshot",async()=>{
 const rows=specimen();
 rows.people.push({id:"FICTIONAL-PERSON",email:"fictional-private@example.invalid"});
 rows.bill_documents.push({id:"FICTIONAL-BILL",byte_size:3,file_bytes:[1,2,3],created_at:"2026-10-29"});
 rows.assessment_reports.push({id:"FICTIONAL-ASSESSMENT",byte_size:3,file_bytes:[1,2,3],status:"owner_review"});
 const {fetchImpl,queries}=fake({rows});
 const result=await collectPreviewSnapshot({query:makeD1ReadClient({token:secret,fetchImpl}),clock:()=>"2026-10-29T01:00:00.000Z"});
 assert.equal(result.snapshot.schema,SNAPSHOT_SCHEMA);
 assert.equal(result.snapshot.source.database_id,PREVIEW_DB_UUID);
 assert.equal(result.snapshot.source.complete_read_only_export,true);
 assert.equal(result.snapshot.tables.people[0].email,"fictional-private@example.invalid");
 assert.equal(result.snapshot.source.table_row_counts.assessment_reports,1);
 assert.equal(result.receipts.query_count,queries.length);
 assert.equal(JSON.stringify(result.receipts).includes("fictional-private@example.invalid"),false);
 assert.ok(queries.every(isReviewedSelect));
 const unchanged=structuredClone(result.snapshot);
 unchanged.source.captured_at="2026-10-29T01:01:00.000Z";
 assert.equal(compareProtectedD1Rows(result.snapshot,unchanged).passed,true);
});
test("fail closed on wrong DB, missing migrations, missing pages, lossy BLOB, or unexpected mutation",async()=>{
 const rows=specimen();rows.assessment_reports.push({id:"FICTIONAL-ASSESSMENT",byte_size:3,file_bytes:[1,2,3]});
 for(const cfg of [{id:"11111111-1111-1111-1111-111111111111"},
   {missingMigration:true},{partial:true},{badBlob:true},{mutated:true},{changeCounts:true}]){
  const {fetchImpl}=fake({rows,...cfg});
  await assert.rejects(()=>collectPreviewSnapshot({query:makeD1ReadClient({token:secret,fetchImpl})}),Error,JSON.stringify(cfg));
 }
 // Incomplete electricity bill bytes must fail just like proposal PDF bytes.
 const corrupted=specimen();
 corrupted.bill_documents.push({id:"FICTIONAL-BILL",byte_size:3,file_bytes:"missing"});
 const another=fake({rows:corrupted});
 await assert.rejects(()=>collectPreviewSnapshot({query:makeD1ReadClient({token:secret,fetchImpl:another.fetchImpl})}),/Lossy bill or PDF BLOB/);
 const client=makeD1ReadClient({token:secret,fetchImpl:async()=>new Response("unauthorised",{status:403})});
 await assert.rejects(()=>client("SELECT COUNT(*) AS n FROM people"),/D1 read unavailable/);
});
test("missing a column from the API response cannot silently appear as a complete original row",async()=>{
 const rows=specimen();
 rows.people.push({id:"FICTIONAL-ROW",email:"private@example.invalid"});
 // Simulate a partial API page response whose schema still contains email.
 const original=fake({rows});
 const corrupt=async (url,options)=>{
   const result=await original.fetchImpl(url,options);
   const body=JSON.parse(await result.text());
   if(JSON.parse(options.body).sql.startsWith("SELECT * FROM people ORDER BY rowid")){
     delete body.result[0].results[0].email;
   }
   return new Response(JSON.stringify(body),{headers:{"cf-ray":"fictional-ray"}});
 };
 await assert.rejects(()=>collectPreviewSnapshot({query:makeD1ReadClient({token:secret,fetchImpl:corrupt})}),/Partial D1 row columns/);
});
test("private snapshot is exclusive and operator receipts contain no customer details or API credentials",async()=>{
 const root=await mkdtemp(join(tmpdir(),"ewm-d1-private-"));
 try{
  const rows=specimen();
  rows.people.push({id:"FICTIONAL-PERSON",email:"not-for-chat@example.invalid"});
  const {fetchImpl}=fake({rows});
  const result=await savePrivateSnapshot({phase:"before",token:secret,fetchImpl,root});
  assert.equal(result.protected_tables,12);
  const path=join(root,"before.d1-raw-snapshot.json");
  const raw=await readFile(path,"utf8");
  const receipts=await readFile(join(root,"before.d1-raw-snapshot.read-receipts.json"),"utf8");
  assert.equal(JSON.parse(raw).source.database_id,PREVIEW_DB_UUID);
  assert.equal((await stat(path)).mode&0o777,0o600);
  assert.equal((await stat(root)).mode&0o777,0o700);
  assert.doesNotMatch(receipts,/not-for-chat|not-a-real-cloudflare-token/);
  await assert.rejects(()=>savePrivateSnapshot({phase:"before",token:secret,fetchImpl,root}),/EEXIST/);
  // A pre-existing source receipt is never replaced and a newly reserved
  // snapshot path is removed instead of becoming unverified private evidence.
  const receiptConflict=join(root,"after-201.d1-raw-snapshot.read-receipts.json");
  await writeFile(receiptConflict,"owner-existing-evidence",{flag:"wx",mode:0o600});
  await assert.rejects(()=>savePrivateSnapshot({phase:"after-201",token:secret,fetchImpl,root}),/EEXIST/);
  assert.equal(await readFile(receiptConflict,"utf8"),"owner-existing-evidence");
  await assert.rejects(()=>readFile(join(root,"after-201.d1-raw-snapshot.json"),"utf8"),/ENOENT/);
  await assert.rejects(()=>savePrivateSnapshot({phase:"invalid",token:secret,fetchImpl,root}),/Invalid phase/);
 }finally{await rm(root,{recursive:true,force:true});}
});
