import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ASSURANCE_PROBES,probePage} from "../../workers/energy-with-mark-follow-up/src/operational-assurance.js";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Actual scheduled stage results are captured once and never duplicated by assurance",()=>{
 const worker=read("workers/energy-with-mark-follow-up/src/index.js");
 const count=(value)=>worker.split(value).length-1;
 assert.equal(count("const actualWork=scheduledSync(env);"),1);
 assert.match(worker,/ctx\.waitUntil\(actualWork\);/);
 assert.match(worker,/if\(isAssuranceSlot\(_event\)\)ctx\.waitUntil\(/);
 assert.match(worker,/actualWork\.then\(/);
 assert.match(worker,/saveHourlyWorkflowOutcomes\(env,new Date\(_event\.scheduledTime\),summary\)/);
 assert.equal(count('runScheduledAcquisitionOutreach(env, new Date(), sentSync.backfill_complete === true)'),1);
 assert.equal(count('runSocialProductionManager(env)'),1);
 assert.match(worker,/stages\.acquisition_outreach=safeStageOutcome/);
 assert.match(worker,/stages\.social_production=safeStageOutcome/);
 assert.match(worker,/stages\.finished_posts=safeStageOutcome/);
 assert.match(worker,/stages\.sent_history=safeStageOutcome/);
 assert.match(worker,/const summary = \{ mail_status: mailStatus,stages \}/);
});
test("My Business owner readback distinguishes provider acceptance from actual delivery and publication",()=>{
 const api=read("functions/api/crm/operational-assurance.ts");
 const page=read("crm/business/operational-assurance.mjs");
 assert.match(api,/readHourlyWorkflowOutcomes/);
 assert.match(api,/operational-assurance\/v1\/hourly-workflow-outcomes\.json/);
 assert.match(api,/existing_worker_pipeline_results_not_independent_delivery_or_publication/);
 assert.match(api,/hourly_outcomes/);
 assert.doesNotMatch(api,/env\.DB\.prepare/);
 assert.match(page,/outcome\.prospecting/);
 assert.match(page,/Not a daily total or proof of delivery/);
 assert.match(page,/from the actual scheduled Worker, not a new check/);
 assert.match(page,/completion of all 190 workflows/);
});
test("Total assurance runtime limit remains two R2 reads/writes per hour and six tiny D1 checks per day",()=>{
 const source=read("workers/energy-with-mark-follow-up/src/operational-assurance.js");
 assert.match(source,/maximum_r2_reads_per_hour:2,maximum_r2_writes_per_hour:2/);
 assert.match(source,/maximum_d1_queries_per_day:6/);
 assert.match(source,/browser_minutes_per_day:0/);
 const outcome=read("workers/energy-with-mark-follow-up/src/operational-outcome-evidence.js");
 assert.doesNotMatch(outcome,/env\.DB\.prepare/);
 assert.match(outcome,/if\(!Number\.isFinite\(time\.getTime\(\)\)\|\|time\.getUTCMinutes\(\)!==0\)/);
 assert.match(outcome,/recent=history/);
});


test("Failed independent Worker tasks are visible in hourly evidence, without a second execution",()=>{
 const worker=read("workers/energy-with-mark-follow-up/src/index.js");
 for(const name of ["native_agents","research_intake","studio_source_intake",
  "finished_posts","social_production"]){
  assert.match(worker,new RegExp('stages\\.'+name+'=stageFailed\\("'+name+'"\\)'));
 }
 assert.equal(worker.split("const actualWork=scheduledSync(env);").length-1,1);
 assert.equal(worker.split("runSocialProductionManager(env)").length-1,1);
 assert.match(worker,/ctx\.waitUntil\(actualWork\)/);
});

test("Owner sees failed hourly jobs prominently, including independent native roles",()=>{
 const page=read("crm/business/operational-assurance.mjs");
 assert.match(page,/background job\(s\) failed in the last recorded run/);
 assert.match(page,/"native_agents","research_intake"/);
 assert.match(page,/No retry was started/);
});

test("Anonymous 401/403 route checks are authentication gates, while real server errors remain issues",async()=>{
 const probe=ASSURANCE_PROBES[0],now=new Date("2026-11-09T01:00:00Z");
 const response=code=>({status:code,headers:new Headers({"content-type":"text/html"}),body:null});
 for(const code of [401,403]){
  const row=await probePage(probe,now,async()=>response(code));
  assert.equal(row.state,"access_or_redirect");
  assert.match(row.reason,/Owner authentication is required/);
 }
 const broken=await probePage(probe,now,async()=>response(500));
 assert.equal(broken.state,"needs_attention");
});
