// EWM Operational Assurance: bounded, read-only live Production checks.
// This is NOT 190-workflow certification. Reachability is never counted as
// a working customer journey. Only one indexed, SELECT-1 D1 probe per four
// hours is allowed. No wide scans, customer sends, media edits,
// changes to deployment settings or billable browser sessions are made here.
import {melbourneDateKey} from "../../../functions/melbourne-time.mjs";
const ROOT="operational-assurance/v1/latest.json";
export const ASSURANCE_PROBES=Object.freeze([
 {id:"today",label:"Today",path:"/crm/today/",marker:"Energy With Mark"},
 {id:"customers",label:"Customers",path:"/crm/customers/"},
 {id:"assessments",label:"Assessments",path:"/crm/work/?section=3"},
 {id:"messages",label:"Messages and follow-ups",path:"/crm/communications/"},
 {id:"proposals",label:"Proposals",path:"/crm/proposals/"},
 {id:"handover",label:"Handover",path:"/crm/work/?section=6"},
 {id:"aftercare",label:"Aftercare",path:"/crm/work/?section=7"},
 {id:"acquisition",label:"Find customers",path:"/crm/acquisition/"},
 {id:"social",label:"Social Media",path:"/crm/social/",marker:'id="ewm-work-publish-controls" hidden'},
 {id:"library",label:"Knowledge and media",path:"/crm/library/"},
 {id:"agents",label:"Specialist agents",path:"/crm/agents/"},
 {id:"business",label:"My Business",path:"/crm/business/",marker:"My Business"}
]);
export const ASSURANCE_BUDGET=Object.freeze({
 existing_cron:"*/15 * * * *",run_at_minute_utc:0,
 probes_per_hour:3,maximum_http_requests_per_hour:3,
 maximum_d1_queries_per_day:6,maximum_d1_result_rows_per_query:1,
 browser_minutes_per_day:0,
 maximum_r2_reads_per_hour:2,maximum_r2_writes_per_hour:2,
 owner_browser_max_writes_per_section_per_hour:1,
 ai_inferences_per_day:1,ai_output_tokens_per_inference:110,
 total_workflows_owner_approved:190,workflow_certifications_automatically_assumed:0
});
// Read one row at most from a single whitelisted Production table every
// fourth hour, to distinguish an Access redirect from a broken data binding.
// No SELECT COUNT(*), joins, ORDER BY or bulk research/sector scans.
const DATA_CHECKS=Object.freeze([
 {id:"enquiries",statement:"SELECT 1 AS present FROM enquiries LIMIT 1"},
 {id:"outbound",statement:"SELECT 1 AS present FROM acquisition_outreach_deliveries LIMIT 1"},
 {id:"social",statement:"SELECT 1 AS present FROM social_batches LIMIT 1"},
 {id:"mail",statement:"SELECT 1 AS present FROM lark_mail_messages LIMIT 1"}
]);
async function checkPrivateDataPlane(env,now){
 const hour=now.getUTCHours();
 if(hour%4!==0)return null;
 const check=DATA_CHECKS[Math.floor(hour/4)%DATA_CHECKS.length];
 const checked_at=now.toISOString();
 if(!env?.DB?.prepare)return {source:check.id,state:"binding_missing",checked_at,
  evidence_class:"single_row_read_only_not_end_to_end"};
 try{
  const result=await env.DB.prepare(check.statement).first();
  return {source:check.id,state:result?"table_reachable_with_rows":"table_reachable_empty",
   checked_at,evidence_class:"single_row_read_only_not_end_to_end"};
 }catch{
  return {source:check.id,state:"data_unavailable",checked_at,
   evidence_class:"single_row_read_only_not_end_to_end"};
 }
}
export const assuranceStorageKey=()=>ROOT;
export function isAssuranceSlot(event){
 const scheduled=Number(event?.scheduledTime);
 return Number.isFinite(scheduled)&&scheduled>0&&new Date(scheduled).getUTCMinutes()===0;
}
const resultRow=(probe,checkedAt,state,httpStatus=null,reason=null)=>({
 id:probe.id,label:probe.label,path:probe.path,state,http_status:httpStatus,
 evidence_class:"live_http_smoke_only_not_end_to_end",
 checked_at:checkedAt,reason
});
export async function probePage(probe,now,fetcher){
 const checkedAt=now.toISOString();
 const url="https://energywithmark.com.au"+probe.path;
 try{
  const response=await fetcher(url,{method:"GET",redirect:"manual",
   headers:{accept:"text/html"},signal:AbortSignal.timeout(3000)});
  const code=Number(response?.status||0);
  if(code===301||code===302||code===303||code===307||code===308){
   const location=String(response?.headers?.get?.("location")||"");
   return resultRow(probe,checkedAt,"access_or_redirect",code,
    location.includes("/cdn-cgi/access")?"Owner sign-in needed for browser test.":"Redirect needs live browser readback.");
  }
  if(code===401||code===403)
   return resultRow(probe,checkedAt,"access_or_redirect",code,
    "Owner authentication is required; the anonymous route check did not test signed-in access.");
  if(code!==200)return resultRow(probe,checkedAt,"needs_attention",code,"The page did not respond with HTTP 200.");
  const type=String(response.headers?.get?.("content-type")||"");
  if(type&&!type.includes("text/html"))
   return resultRow(probe,checkedAt,"needs_attention",code,"Unexpected HTML content type.");
  if(probe.marker){
   const size=Number(response.headers?.get?.("content-length")||0);
   if(size>200000)return resultRow(probe,checkedAt,"not_checked",code,"Content exceeds safe probe read limit.");
   const body=await response.text();
   if(body.length>200000)return resultRow(probe,checkedAt,"not_checked",code,"Response exceeded safe content limit.");
   if(!body.includes(probe.marker))
    return resultRow(probe,checkedAt,"needs_attention",code,"Expected interface element missing from live response.");
  }else await response.body?.cancel?.();
  return resultRow(probe,checkedAt,"reachable",code,null);
 }catch{
  return resultRow(probe,checkedAt,"needs_attention",null,"Live route check failed or timed out.");
 }
}
export function summarizeAssurance(snapshot,now=new Date()){
 const rows=(snapshot?.checks||[]).filter(x=>ASSURANCE_PROBES.some(p=>p.id===x?.id));
 const byId=new Map(rows.map(x=>[x.id,x]));
 const checks=ASSURANCE_PROBES.map(probe=>{
  const found=byId.get(probe.id);
  if(!found)return {id:probe.id,label:probe.label,path:probe.path,state:"not_checked",
   reason:"No live evidence yet.",evidence_class:"not_tested"};
  const age=now.getTime()-Date.parse(String(found.checked_at||""));
  if(!Number.isFinite(age)||age>6*60*60*1000||age< -60000)
   return {...found,state:"stale",reason:"Last live check is older than six hours."};
  return found;
 });
 const counts={reachable:0,needs_attention:0,access_or_redirect:0,unverified:0};
 for(const check of checks){
  if(check.state==="reachable")counts.reachable++;
  else if(check.state==="needs_attention")counts.needs_attention++;
  else if(check.state==="access_or_redirect")counts.access_or_redirect++;
  else counts.unverified++;
 }
 return {checks,counts,certified_workflows:0,total_approved_workflows:190,
  measured_proof:"live HTTP reachability, not user/browser workflow outcomes"};
}
async function dailyAdvisory(env,checkedAt,summary){
 if(env?.EWM_ASSURANCE_AI_ENABLED!=="true"||typeof env?.AI?.run!=="function")
  return {state:"disabled",reason:"No Workers AI binding or limited daily AI review disabled."};
 try{
  const problems=summary.checks.filter(x=>x.state==="needs_attention"||x.state==="stale")
   .slice(0,5).map(x=>x.id+":"+x.state).join(", ")||"none";
  const prompt="Act as a careful Australian small-business software QA expert. "+
   "These are low-cost HTTP smoke checks, NOT proof of customer workflows. "+
   "Reported issues: "+problems+". Propose at most ONE specific low-risk "+
   "diagnostic or usability improvement in under 60 words. "+
   "Never claim a deployment, browser test, email send or publication happened. "+
   "Do not request paid services, remove data, relax legal safeguards or act on a user.";
  const result=await env.AI.run("@cf/meta/llama-3.2-1b-instruct",{
   messages:[{role:"user",content:prompt}],max_tokens:110,temperature:0.1
  });
  const answer=String(result?.response||result?.text||"").slice(0,600).trim();
  return answer?{state:"advice_only",created_at:checkedAt,text:answer,
    changes_applied:0,independently_tested:false}:{state:"no_advice",created_at:checkedAt};
 }catch{return {state:"unavailable",created_at:checkedAt,
  reason:"Small daily AI review unavailable; deterministic checks continued."};}
}
export async function runHourlyOperationalAssurance(env,now=new Date(),fetcher=fetch){
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {state:"preview_disabled",checks_run:0};
 if(!env?.EWM_MEDIA?.get||!env?.EWM_MEDIA?.put)
  return {state:"storage_unavailable",checks_run:0};
 const hour=now.getUTCHours(),slot=now.toISOString().slice(0,13);
 let prior=null;
 try{
  const saved=await env.EWM_MEDIA.get(ROOT);
  if(saved)prior=await saved.json();
 }catch{return {state:"storage_read_failed",checks_run:0};}
 if(prior?.slot===slot)return {state:"already_checked_this_hour",checks_run:0};
 const start=(hour%4)*ASSURANCE_BUDGET.probes_per_hour;
 const selected=ASSURANCE_PROBES.slice(start,start+ASSURANCE_BUDGET.probes_per_hour);
 const checked=await Promise.all(selected.map(p=>probePage(p,now,fetcher)));
 const checks=new Map((prior?.checks||[]).filter(x=>ASSURANCE_PROBES.some(p=>p.id===x.id))
  .map(x=>[x.id,x]));
 for(const row of checked)checks.set(row.id,row);
 const summary=summarizeAssurance({checks:[...checks.values()]},now);
 const privateResult=await checkPrivateDataPlane(env,now);
 const privateData=privateResult||prior?.private_data||null;
 const day=melbourneDateKey(now);
 let ai=prior?.ai||{state:"not_run"};
 // One tiny daily inference; no customer data, code changes, browser or D1.
 if(hour===0&&ai?.day!==day){
  ai={...await dailyAdvisory(env,now.toISOString(),summary),day};
 }
 const snapshot={
  schema:"ewm-operational-assurance-v1",slot,checked_at:now.toISOString(),
  status:summary.counts.needs_attention||["data_unavailable","binding_missing"].includes(privateData?.state)?"attention_required":"monitoring",
  source:"existing follow-up Worker hourly cron",
  evidence_class:"live_http_smoke_only_not_end_to_end",
  checks:[...checks.values()].slice(0,12),counts:summary.counts,ai,
  private_data:privateData,
  costs:ASSURANCE_BUDGET,certified_workflows:0,total_approved_workflows:190,
  auto_repairs_applied:0,customer_actions_performed:0,
  next_step:"Live authenticated browser and provider receipts are needed for actual workflow certification."
 };
 try{
  await env.EWM_MEDIA.put(ROOT,JSON.stringify(snapshot),{
   httpMetadata:{contentType:"application/json"},
   customMetadata:{slot,status:snapshot.status}
  });
 }catch{return {state:"storage_write_failed",checks_run:checked.length,
  failures:checked.filter(x=>x.state==="needs_attention").length};}
 return {state:snapshot.status,checks_run:checked.length,
  failures:checked.filter(x=>x.state==="needs_attention").length,
  ai_state:ai.state,r2_writes:1,d1_queries:privateResult?.state==="binding_missing"?0:privateResult?1:0};
}
