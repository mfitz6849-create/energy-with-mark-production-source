import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {summarizeAssurance,ASSURANCE_BUDGET,ASSURANCE_PROBES} from "../../../workers/energy-with-mark-follow-up/src/operational-assurance.js";

type AssuranceEnv=Env&{EWM_MEDIA?:R2Bucket};
const json=(body:unknown,status=200)=>Response.json(body,{status,
 headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
async function readOwnerBrowserObservations(storage:R2Bucket,now:Date){
 const sections=["business_overview","social_work"],records=[];
 for(const section of sections){
  try{
   const object=await storage.get("operational-assurance/v1/browser/"+section+".json");
   if(!object)continue;
   const row=await object.json<any>();
   if(row?.schema!=="ewm-assurance-owner-browser-record-v1"||row.section!==section)continue;
   const age=now.getTime()-Date.parse(String(row.observed_at||""));
   if(!Number.isFinite(age)||age< -60000||age>7*86400000)continue;
   records.push({
    section,observed_at:row.observed_at,
    state:age>86400000?"stale_owner_session":row.observed_result,
    results:section==="social_work"?{
     queue_readable:row.results?.queue_readable===true,
     receipts_readable:row.results?.receipts_readable===true,
     ready_count:Number(row.results?.ready_count||0),
     receipts_count:Number(row.results?.receipts_count||0),
     zip_controls_hidden:row.results?.zip_controls_hidden===true,
     next_action_visible:row.results?.next_action_visible===true,
     receipt_details_visible:row.results?.receipt_details_visible===true
    }:{
     today_summary_loaded:row.results?.today_summary_loaded===true,
     business_performance_loaded:row.results?.business_performance_loaded===true,
     agent_operations_loaded:row.results?.agent_operations_loaded===true,
     dashboard_stats_rendered:row.results?.dashboard_stats_rendered===true
    },
    evidence_class:"authenticated_owner_browser_partial_journey_not_certified"
   });
  }catch{/* A missing or invalid browser observation cannot certify a workflow. */}
 }
 return records;
}
async function readHourlyWorkflowOutcomes(storage:R2Bucket,now:Date){
 try{
  const obj=await storage.get("operational-assurance/v1/hourly-workflow-outcomes.json");
  if(!obj)return null;
  const row=await obj.json<any>();
  if(row?.schema!=="ewm-operational-workflow-outcomes-v1")return null;
  const age=now.getTime()-Date.parse(String(row.checked_at||""));
  if(!Number.isFinite(age)||age< -60000||age>7*86400000)return null;
  const allowed=["attempted","accepted_by_lark","registered","pending_media","tracked",
    "imported","held","deferred","uncertain","scheduled","published","processed","considered"];
  const stages=(Array.isArray(row.stages)?row.stages:[]).slice(0,12).map((x:any)=>({
   name:String(x.name||"unknown").slice(0,40),
   status:String(x.status||"unverified").slice(0,55),
   counts:Object.fromEntries(allowed.filter(k=>Number.isSafeInteger(x.counts?.[k])&&
    x.counts[k]>=0&&x.counts[k]<=1000000).map(k=>[k,x.counts[k]]))
  }));
  const count=Number(row.prospecting?.provider_accepted);
  return {checked_at:row.checked_at,mail_status:String(row.mail_status||"unverified").slice(0,50),
   state:age>90*60000?"stale":"recent",
   recorded_hourly_samples:Math.min(24,Array.isArray(row.recent)?row.recent.length:0),
   stages,prospecting:{status:String(row.prospecting?.status||"not_observed").slice(0,55),
    accepted_by_lark:Number.isSafeInteger(count)&&count>=0&&count<=1000000?count:0},
   evidence_class:"existing_worker_pipeline_results_not_independent_delivery_or_publication"};
 }catch{return null;}
}
const OWNER_ROUTE_KEY="operational-assurance/v1/browser/owner-route-checks.json";
const OWNER_ROUTE_SCHEMA="ewm-owner-route-checks-v1";
async function readOwnerRouteEvidence(storage:R2Bucket,now:Date){
 try{
  const obj=await storage.get(OWNER_ROUTE_KEY);
  if(!obj)return null;
  const row=await obj.json<any>();
  if(row?.schema!==OWNER_ROUTE_SCHEMA||!Array.isArray(row.checks))return null;
  const age=now.getTime()-Date.parse(String(row.checked_at||""));
  if(!Number.isFinite(age)||age< -60000||age>7*86400000)return null;
  const checks=ASSURANCE_PROBES.map(probe=>{
   const saved=row.checks.find((x:any)=>x?.id===probe.id&&x.path===probe.path);
   if(!saved)return null;
   const state=age>86400000?"stale":saved.state;
   return {id:probe.id,label:probe.label,path:probe.path,state,
    http_status:saved.http_status??null,
    checked_at:row.checked_at,source:"authenticated_browser",
    reason:state==="stale"?"Signed-in browser result is older than 24 hours.":String(saved.reason||"").slice(0,160),
    evidence_class:"owner_browser_reported_route_reachability_not_workflow_certification"};
  }).filter(Boolean);
  return {checked_at:row.checked_at,checks,current:age<=86400000};
 }catch{return null;}
}
export const onRequestPost:PagesFunction<AssuranceEnv>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!await requireOwner(request,env))
  return json({ok:false,error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA?.put||!env.EWM_MEDIA?.get)
  return json({ok:false,error:"Private health-record storage is unavailable."},503);
 if(request.headers.get("origin")!==new URL(request.url).origin||
    !request.headers.get("content-type")?.includes("application/json"))
  return json({ok:false,error:"Use the signed-in System Health page."},403);
 let payload:any;
 try{
  const raw=await request.text();
  if(raw.length>10000)return json({ok:false,error:"Route evidence exceeds safe size."},413);
  payload=JSON.parse(raw);
 }catch{return json({ok:false,error:"Invalid route evidence."},400);}
 const checks=payload?.checks;
 if(payload?.schema!==OWNER_ROUTE_SCHEMA||!Array.isArray(checks)||
    checks.length!==ASSURANCE_PROBES.length)
  return json({ok:false,error:"All 12 whitelisted route results are required."},400);
 const allowed=new Map(ASSURANCE_PROBES.map(p=>[p.id,p.path]));
 const seen=new Set<string>();
 for(const x of checks){
  if(!x||!allowed.has(x.id)||allowed.get(x.id)!==x.path||seen.has(x.id)||
     !["reachable","needs_attention","access_or_redirect","not_checked"].includes(x.state)||
     (x.http_status!==null&&(!Number.isInteger(x.http_status)||x.http_status<0||x.http_status>599))||
     typeof x.reason!=="string"||x.reason.length>160)
   return json({ok:false,error:"Invalid or duplicated route evidence."},400);
  seen.add(x.id);
 }
 const now=new Date(),previous=await readOwnerRouteEvidence(env.EWM_MEDIA,now);
 if(previous&&now.getTime()-Date.parse(previous.checked_at)<3600000)
  return json({ok:false,error:"Signed-in routes were already checked within the last hour. Refresh to view saved evidence."},429);
 const saved={schema:OWNER_ROUTE_SCHEMA,checked_at:now.toISOString(),
  evidence_class:"owner_browser_reported_route_reachability_not_workflow_certification",
  method:"authenticated_same_origin_browser_get",checks:checks.map((x:any)=>({
   id:x.id,path:x.path,state:x.state,http_status:x.http_status,reason:x.reason}))};
 try{
  await env.EWM_MEDIA.put(OWNER_ROUTE_KEY,JSON.stringify(saved),{
   httpMetadata:{contentType:"application/json"},
   customMetadata:{source:"owner_authenticated_browser"}});
  return json({ok:true,saved:checks.length,checked_at:saved.checked_at,
   evidence_class:saved.evidence_class,customer_actions_performed:0});
 }catch{return json({ok:false,error:"Could not save the private route checks."},503);}
};
export const onRequestGet:PagesFunction<AssuranceEnv>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!await requireOwner(request,env))
  return json({ok:false,error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA?.get)
  return json({ok:false,error:"Operational Assurance private storage is not connected."},503);
 try{
  const browser_observations=await readOwnerBrowserObservations(env.EWM_MEDIA,new Date());
  const hourly_outcomes=await readHourlyWorkflowOutcomes(env.EWM_MEDIA,new Date());
  const browser_route_evidence=await readOwnerRouteEvidence(env.EWM_MEDIA,new Date());
  const object=await env.EWM_MEDIA.get("operational-assurance/v1/latest.json");
  if(!object)return json({ok:true,state:"not_yet_run",latest:null,
   total_approved_workflows:190,certification:"not_measured",
   message:"The hourly assurance Worker has not yet stored its first result. No workflow has been certified by this monitor.",
   browser_observations,hourly_outcomes,browser_route_evidence,budget:ASSURANCE_BUDGET});
  const data=await object.json<any>();
  if(data?.schema!=="ewm-operational-assurance-v1")
   return json({ok:false,error:"Assurance storage has an unexpected format."},503);
  const now=new Date();
  const summary=summarizeAssurance(data,now);
  const browserRows=new Map((browser_route_evidence?.checks||[]).map((x:any)=>[x.id,x]));
  const checks=summary.checks.map((row:any)=>browserRows.get(row.id)||{...row,source:"anonymous_worker"});
  const counts={reachable:0,needs_attention:0,access_or_redirect:0,unverified:0};
  for(const row of checks){
   if(row.state==="reachable")counts.reachable++;
   else if(row.state==="needs_attention")counts.needs_attention++;
   else if(row.state==="access_or_redirect")counts.access_or_redirect++;
   else counts.unverified++;
  }
  const ageMs=now.getTime()-Date.parse(String(data.checked_at||""));
  const stale=!Number.isFinite(ageMs)||ageMs< -60000||ageMs>90*60000;
  return json({ok:true,state:stale?"stale":data.status,
   checked_at:data.checked_at,slot:data.slot,browser_observations,hourly_outcomes,browser_route_evidence,
   checks,counts,
   private_data:data.private_data&&typeof data.private_data==="object"?{
    source:String(data.private_data.source||"unknown").slice(0,35),
    state:String(data.private_data.state||"unverified").slice(0,60),
    checked_at:String(data.private_data.checked_at||"").slice(0,50)
   }:null,
   ai:data.ai&&typeof data.ai==="object"?{
    state:String(data.ai.state||"unknown"),
    text:typeof data.ai.text==="string"?data.ai.text.slice(0,600):null,
    created_at:data.ai.created_at||null,changes_applied:0
   }:null,
   budget:ASSURANCE_BUDGET,total_approved_workflows:190,
   certification:"not_measured_by_http_monitor",
   customer_actions_performed:0,
   message:stale?"Hourly assurance has not run recently. Check the Production Worker Cron.":null,
   evidence_class:"live_http_smoke_only_not_end_to_end"});
 }catch{
  return json({ok:false,error:"Could not read the latest private assurance result. No outcome has been assumed."},503);
 }
};