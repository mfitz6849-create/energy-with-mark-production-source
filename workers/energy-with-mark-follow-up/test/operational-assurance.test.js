import test from "node:test";
import assert from "node:assert/strict";
import {ASSURANCE_PROBES,ASSURANCE_BUDGET,isAssuranceSlot,
 runHourlyOperationalAssurance,summarizeAssurance,assuranceStorageKey}
 from "../src/operational-assurance.js";

const okFetch=async(url)=>{
 const content='Energy With Mark My Business id="ewm-work-publish-controls" hidden';
 return {status:200,headers:{get:k=>k==="content-type"?"text/html":null},
  text:async()=>content,body:{cancel:async()=>{}}};
};
function envFactory(){
 const state={records:new Map(),gets:0,puts:0,queries:0,aiCalls:0};
 const env={
  EWM_WORKER_PREVIEW:"production",
  EWM_ASSURANCE_AI_ENABLED:"true",
  EWM_MEDIA:{
   async get(key){state.gets++;const v=state.records.get(key);return v?{json:async()=>structuredClone(v)}:null;},
   async put(key,value){state.puts++;state.records.set(key,JSON.parse(value));}
  },
  DB:{prepare(sql){state.queries++;
   assert.match(sql,/^SELECT 1 AS present FROM (?:enquiries|acquisition_outreach_deliveries|social_batches|lark_mail_messages) LIMIT 1$/);
   return {first:async()=>({present:1})};
  }},
  AI:{async run(model,options){
   state.aiCalls++;
   assert.equal(model,"@cf/meta/llama-3.2-1b-instruct");
   assert.ok(options.max_tokens<=110);
   assert.equal(options.messages.length,1);
   return {response:"Inspect the next failing business screen before considering a reversible change."};
  }}
 };
 return {env,state};
}
test("Bounded assurance reuses one cron: 3 pages/hour, zero D1, R2 storage, 12 areas after four slots",async()=>{
 const {env,state}=envFactory(),hits=[];
 assert.equal(ASSURANCE_PROBES.length,12);
 assert.equal(ASSURANCE_BUDGET.probes_per_hour,3);
 assert.equal(ASSURANCE_BUDGET.maximum_d1_queries_per_day,6);
 assert.equal(ASSURANCE_BUDGET.browser_minutes_per_day,0);
 assert.equal(ASSURANCE_BUDGET.existing_cron,"*/15 * * * *");
 const fetcher=async(url,opts)=>{hits.push(url);assert.equal(opts.method,"GET");return okFetch(url);};
 for(let hour=0;hour<4;hour++){
  const result=await runHourlyOperationalAssurance(env,new Date("2026-11-07T"+String(hour).padStart(2,"0")+":00:00Z"),fetcher);
  assert.equal(result.checks_run,3);
  assert.equal(result.r2_writes,1);
  assert.equal(result.d1_queries,hour===0?1:0);
 }
 assert.equal(hits.length,12);
 assert.equal(state.gets,4);assert.equal(state.puts,4);assert.equal(state.queries,1);
 assert.equal(state.records.get(assuranceStorageKey()).private_data.source,"enquiries");
 assert.equal(state.aiCalls,1);
 const snapshot=state.records.get(assuranceStorageKey());
 assert.equal(snapshot.checks.length,12);
 assert.equal(snapshot.certified_workflows,0);
 assert.equal(snapshot.auto_repairs_applied,0);
 assert.equal(snapshot.customer_actions_performed,0);
 const summary=summarizeAssurance(snapshot,new Date("2026-11-07T03:20:00Z"));
 assert.equal(summary.counts.reachable,12);
 assert.equal(summary.total_approved_workflows,190);
 const duplicate=await runHourlyOperationalAssurance(env,new Date("2026-11-07T03:00:00Z"),fetcher);
 assert.equal(duplicate.state,"already_checked_this_hour");
 assert.equal(hits.length,12);assert.equal(state.puts,4);
});
test("Quarter-hour native Worker run never schedules assurance; previews remain isolated",async()=>{
 assert.equal(isAssuranceSlot({scheduledTime:Date.parse("2026-11-07T01:00:00Z")}),true);
 assert.equal(isAssuranceSlot({scheduledTime:Date.parse("2026-11-07T01:15:00Z")}),false);
 assert.equal(isAssuranceSlot({}),false);
 const {env,state}=envFactory();
 env.EWM_WORKER_PREVIEW="isolated";
 const r=await runHourlyOperationalAssurance(env,new Date(),()=>{throw Error("Should never probe Preview");});
 assert.equal(r.state,"preview_disabled");
 assert.equal(state.puts,0);assert.equal(state.gets,0);assert.equal(state.aiCalls,0);
});
test("Unreachable routes remain faults, signed-in redirects are NOT certified, stale evidence expires",async()=>{
 const {env,state}=envFactory();
 const fetcher=async url=>{
  if(url.endsWith("/crm/today/"))return {status:503,headers:{get:()=>null}};
  if(url.endsWith("/crm/customers/"))return {status:302,headers:{get:key=>key==="location"?"/cdn-cgi/access/login":null}};
  return okFetch(url);
 };
 const r=await runHourlyOperationalAssurance(env,new Date("2026-11-07T00:00:00Z"),fetcher);
 assert.equal(r.failures,1);
 const check=state.records.get(assuranceStorageKey());
 const summary=summarizeAssurance(check,new Date("2026-11-07T00:20:00Z"));
 assert.equal(summary.counts.needs_attention,1);
 assert.equal(summary.counts.access_or_redirect,1);
 assert.equal(summary.counts.reachable,1);
 assert.equal(summary.counts.unverified,9);
 const stale=summarizeAssurance(check,new Date("2026-11-07T09:00:00Z"));
 assert.equal(stale.counts.reachable,0);
 assert.equal(stale.counts.needs_attention,0);
 assert.equal(stale.counts.unverified,12);
});
test("A full 24-hour cycle uses at most six single-row D1 queries, not 96",async()=>{
 const {env,state}=envFactory();
 const fetcher=async()=>okFetch();
 for(let h=0;h<24;h++){
  const now=new Date("2026-11-07T"+String(h).padStart(2,"0")+":00:00Z");
  const report=await runHourlyOperationalAssurance(env,now,fetcher);
  assert.equal(report.checks_run,3);
  assert.equal(report.d1_queries,h%4===0?1:0);
 }
 assert.equal(state.queries,6);
 assert.equal(state.puts,24);
 assert.equal(state.gets,24);
 assert.equal(state.aiCalls,1);
});
test("D1 free-tier exhaustion is reported without retry loops or losing R2 checks",async()=>{
 const {env,state}=envFactory();
 env.DB={prepare(){state.queries++;throw Error("D1 daily read limit");}};
 const r=await runHourlyOperationalAssurance(env,new Date("2026-11-07T00:00:00Z"),okFetch);
 assert.equal(r.state,"attention_required");
 assert.equal(r.d1_queries,1);
 assert.equal(state.puts,1);
 assert.equal(state.records.get(assuranceStorageKey()).private_data.state,"data_unavailable");
});
test("Worker actions have a strict six-queries/day D1 cap and no paid browser dependency",()=>{
 assert.equal(ASSURANCE_BUDGET.maximum_http_requests_per_hour,3);
 assert.equal(ASSURANCE_BUDGET.maximum_d1_queries_per_day,6);
 assert.equal(ASSURANCE_BUDGET.maximum_d1_result_rows_per_query,1);
 assert.equal(ASSURANCE_BUDGET.maximum_r2_reads_per_hour,2);
 assert.equal(ASSURANCE_BUDGET.maximum_r2_writes_per_hour,2);
 assert.equal(ASSURANCE_BUDGET.ai_inferences_per_day,1);
 assert.equal(ASSURANCE_BUDGET.ai_output_tokens_per_inference,110);
 assert.equal(ASSURANCE_BUDGET.workflow_certifications_automatically_assumed,0);
});