// Promote independently source-checked public intelligence into ONE existing Knowledge Hub.
// Email packages remain untrusted; only official source text can pass this narrow gate.
// A promoted record creates internal research/sector work, never an external action.
import {parseIntelligencePackage,intelligenceSourceContains,intelligenceAction} from "../../../functions/intelligence-policy.mjs";
// Official programme pages can exceed 400 KB before their source text appears.
// Retain a strict 512 KB ceiling to prevent unbounded verification fetches.
const MAX_HTML=512000;
const stamp=()=>new Date().toISOString();
async function digest(value){
 const bytes=new TextEncoder().encode(value);
 const h=await crypto.subtle.digest("SHA-256",bytes);
 return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
async function readBoundedText(response){
 const length=Number(response.headers.get("content-length")||0);
 if(Number.isFinite(length)&&length>MAX_HTML)return null;
 if(!response.body)return null;
 const reader=response.body.getReader(),parts=[];let size=0;
 try{
  while(true){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>MAX_HTML){await reader.cancel("bounded official source");return null}
   parts.push(value);
  }
 }finally{try{reader.releaseLock()}catch{}}
 const bytes=new Uint8Array(size);let pos=0;
 for(const part of parts){bytes.set(part,pos);pos+=part.byteLength}
 return new TextDecoder("utf-8").decode(bytes);
}
async function verifyOfficialExcerpt(item,fetcher){
 let response;
 try{response=await fetcher(item.source_url,{
  method:"GET",redirect:"manual",
  headers:{"accept":"text/html,text/plain"},
  signal:AbortSignal.timeout(6500)
 })}catch{return {ok:false,reason:"official_source_unavailable"}}
 const type=response.headers.get("content-type")||"";
 if(!response.ok||response.redirected||!/^text\/(html|plain)/i.test(type))
  return {ok:false,reason:"official_source_not_html"};
 const html=await readBoundedText(response);
 if(!html||!intelligenceSourceContains(html,item.source_excerpt))
  return {ok:false,reason:"official_excerpt_not_confirmed"};
 return {ok:true,checked_at:stamp()};
}
async function persistFinding(db,item,checkedAt){
 const hex=await digest(item.source_url+"|"+item.title.toLowerCase());
 const id="intel-"+hex.slice(0,36),action=intelligenceAction(item);
 const due=new Date(Date.parse(checkedAt)+7*86400000).toISOString();
 const evidence=JSON.stringify({source_checked_at:checkedAt,source_excerpt:item.source_excerpt,
  excerpt_matched_on_official_page:true,programme_eligibility_verified:false,
  automatic_action:"internal_jobs_only",public_claims_approved:false,marketing_permission_granted:false});
 const insert=await db.prepare("INSERT OR IGNORE INTO ewm_knowledge_findings(id,title,category,summary,source_url,source_checked_at,jurisdiction,applicability,status,review_due_at,observed_at,observed_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
  .bind(id,item.title,item.category,item.summary,item.source_url,checkedAt,
   item.jurisdiction,item.applicability,"needs_review",due,checkedAt,"source_excerpt_confirmed").run();
 const created=Number(insert.meta?.changes||0)===1;
 if(created){
  await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,source_url,evidence_json) VALUES(?,?,?,?, 'delegated', ?, ?, 'intelligence_verification', ?, ?, ?)")
   .bind(crypto.randomUUID(),"knowledge_research","Verify opportunity: "+item.title.slice(0,90),
    "Read the official source and confirm dates, eligibility, limitations and business relevance. This finding is source-checked but NOT approved as an open grant or customer claim.",
    2,"/crm/library/","intel-review:"+id,item.source_url,evidence).run();
  await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,source_url,evidence_json) VALUES(?,?,?,?, 'delegated', ?, ?, 'intelligence_action', ?, ?, ?)")
   .bind(crypto.randomUUID(),action.agent,action.title+": "+item.title.slice(0,75),
    action.detail+" Topic: "+item.title+". Sector: "+item.sector+".",
    action.priority,action.href,"intel-action:"+id,item.source_url,evidence).run();
 }
 return {id,created,work_assigned:created?2:0,source_checked_at:checkedAt,
  source_excerpt_confirmed:true,programme_eligibility_verified:false,external_actions:0};
}
export async function ingestIntelligencePackage(db,input,fetcher=fetch){
 const parsed=parseIntelligencePackage(input);
 if(!parsed.ok)return {status:"held",reason:parsed.reason,records:[]};
 let inserted=0,assigned=0,unverified=0;
 const records=[];
 for(const item of parsed.findings){
  const source=await verifyOfficialExcerpt(item,fetcher);
  if(!source.ok){unverified++;records.push({title:item.title,status:"held",reason:source.reason});continue}
  const recorded=await persistFinding(db,item,source.checked_at);
  if(recorded.created)inserted++;
  assigned+=recorded.work_assigned;
  records.push({title:item.title,status:recorded.created?"routed":"existing",
   knowledge_id:recorded.id,source_checked_at:recorded.source_checked_at});
 }
 return {status:unverified?"partial":"processed",inserted,assigned,unverified,records,
  public_claims_published:0,customer_emails_sent:0,customer_records_changed:0};
}
export async function reconcileHeldIntelligence(db,fetcher=fetch){
 // Old transfers remain HELD until the entire source-and-claim gate succeeds.
 // Two packages maximum per manager run; never retry a source-known-bad payload every hour.
 const table=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ewm_internal_transfer_receipts'").first();
 if(!table?.name)return {status:"awaiting_transfer_receipts",processed:0,inserted:0,assigned:0};
 const found=await db.prepare("SELECT transfer_id,held_payload FROM ewm_internal_transfer_receipts WHERE kind='knowledge_hub' AND state='held' AND reason='requires_normal_workflow_validation' ORDER BY received_at ASC LIMIT 2").all();
 if(found?.success===false)return {status:"unavailable",processed:0};
 let processed=0,inserted=0,assigned=0,held=0;
 for(const item of found.results||[]){
  let packageData;try{packageData=JSON.parse(item.held_payload)}catch{packageData=null}
  let result;
  try{result=await ingestIntelligencePackage(db,packageData,fetcher)}
  catch{result={status:"held",reason:"knowledge_storage_unavailable"}}
  const complete=result.status==="processed";
  const reason=complete?"source_checked_delegated":result.status==="partial"?
   "intelligence_needs_source_review":result.reason||"intelligence_not_eligible";
  const changed=await db.prepare("UPDATE ewm_internal_transfer_receipts SET reason=? WHERE transfer_id=? AND kind='knowledge_hub' AND state='held' AND reason='requires_normal_workflow_validation'")
   .bind(reason,item.transfer_id).run();
  if(Number(changed?.meta?.changes||0)!==1)continue;
  processed++;inserted+=Number(result.inserted||0);assigned+=Number(result.assigned||0);
  if(!complete)held++;
 }
 return {status:"checked",processed,inserted,assigned,held,
  no_unverified_claims_published:true,no_customer_contact:true};
}
