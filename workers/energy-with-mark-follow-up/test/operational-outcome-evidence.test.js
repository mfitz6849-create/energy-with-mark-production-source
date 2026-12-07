import test from "node:test";
import assert from "node:assert/strict";
import {OUTCOME_KEY,safeStageOutcome,compactWorkflowOutcomes,saveHourlyWorkflowOutcomes}
 from "../src/operational-outcome-evidence.js";

const now=new Date("2026-11-07T00:00:00Z");
const stageData={
 acquisition_outreach:safeStageOutcome("acquisition_outreach",{
  status:"no_eligible_drafts",attempted:0,accepted_by_lark:0,held:0,
  customer_name:"never store",email:"private@example.com",access_token:"secret"}),
 social_production:safeStageOutcome("social_production",{status:"production_queue_refreshed",
  tracked:12,scheduled:0,published:0,creator_notes:"internal"}),
 finished_posts:safeStageOutcome("finished_posts",{status:"processed",
  considered:8,registered:2,pending_media:3,invalid:0})
};
function fixture(){
 const store=new Map(),metrics={gets:0,puts:0,d1:0};
 const env={EWM_MEDIA:{
  async get(key){metrics.gets++;const value=store.get(key);return value?{json:async()=>structuredClone(value)}:null;},
  async put(key,data){metrics.puts++;store.set(key,JSON.parse(data));}
 },DB:{prepare(){metrics.d1++;throw Error("No new D1 reads allowed");}}};
 return {env,store,metrics};
}
test("Sanitize actual stage returns, exclude customer data and preserve honest zero-send status",()=>{
 const rows=Object.values(stageData);
 assert.equal(rows.length,3);
 assert.equal(stageData.acquisition_outreach.status,"no_eligible_drafts");
 assert.equal(stageData.acquisition_outreach.counts.accepted_by_lark,0);
 const full=JSON.stringify(rows);
 assert.doesNotMatch(full,/private@example.com|customer_name|access_token|secret/);
 assert.equal(safeStageOutcome("random_script",{status:"sent"}),null);
 assert.equal(safeStageOutcome("finished_posts",{status:"Free text with PII",registered:9e12}).status,
  "unclassified");
 const summary=compactWorkflowOutcomes({mail_status:"ok",stages:stageData},now);
 assert.equal(summary.workflows_certified,0);
 assert.equal(summary.customer_messages_sent_by_assurance,0);
 assert.equal(summary.prospecting.provider_accepted,0);
 assert.equal(summary.prospecting.status,"no_eligible_drafts");
 assert.equal(summary.stages.length,3);
 assert.doesNotMatch(JSON.stringify(summary),/private@example.com|customer_name/);
});
test("One hourly result writes one private R2 record after existing stages; never sends or queries D1",async()=>{
 const {env,store,metrics}=fixture();
 const once=await saveHourlyWorkflowOutcomes(env,now,{mail_status:"ok",stages:stageData});
 assert.equal(once.saved,true);
 assert.equal(once.r2_reads,1);assert.equal(once.r2_writes,1);
 assert.equal(once.d1_queries,0);
 assert.equal(store.get(OUTCOME_KEY).recent.length,1);
 const duplicate=await saveHourlyWorkflowOutcomes(env,now,{mail_status:"ok",stages:stageData});
 assert.equal(duplicate.saved,false);
 assert.equal(duplicate.state,"already_saved");
 assert.equal(metrics.puts,1);assert.equal(metrics.d1,0);
 const notDue=await saveHourlyWorkflowOutcomes(env,new Date("2026-11-07T00:15:00Z"),
  {mail_status:"ok",stages:stageData});
 assert.equal(notDue.state,"not_hourly_slot");
 assert.equal(metrics.puts,1);
});
test("Rolling history is bounded to 24 hourly samples and does not grow R2 objects indefinitely",async()=>{
 const {env,store,metrics}=fixture();
 for(let h=0;h<27;h++){
  const time=new Date(now.getTime()+h*3600000);
  const result=await saveHourlyWorkflowOutcomes(env,time,{mail_status:"ok",stages:stageData});
  assert.equal(result.saved,true);
 }
 const latest=store.get(OUTCOME_KEY);
 assert.equal(latest.recent.length,24);
 assert.equal(latest.slot,"2026-11-08T02");
 assert.equal(latest.workflows_certified,0);
 assert.equal(metrics.gets,27);assert.equal(metrics.puts,27);
 assert.equal(metrics.d1,0);
});
test("Missing private R2 binding cannot run a second acquisition job",async()=>{
 const result=await saveHourlyWorkflowOutcomes({EWM_MEDIA:null},now,{mail_status:"ok",stages:stageData});
 assert.equal(result.state,"storage_missing");
});
