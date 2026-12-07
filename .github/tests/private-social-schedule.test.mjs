import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {PRIVATE_SOCIAL_SCHEDULE,validHistoricalSocialSchedule,loadPrivateSocialSchedule} from "../../functions/private-social-schedule.mjs";
test("Historical social evidence requires complete protected source and cannot be inferred",async()=>{
 const v={metricool:{records:Array(29).fill({synthetic:true})},ownerPlan:{records:Array(20).fill({synthetic:true})},publishingEvidence:[{synthetic:true}]};
 assert.equal(validHistoricalSocialSchedule(v),true);
 assert.equal(validHistoricalSocialSchedule({...v,metricool:{records:[]}}),false);
 assert.equal(validHistoricalSocialSchedule(null),false);
 assert.equal(await loadPrivateSocialSchedule(null),null);
 assert.equal(await loadPrivateSocialSchedule({get:async()=>null}),null);
 assert.equal(await loadPrivateSocialSchedule({get:async()=>({size:PRIVATE_SOCIAL_SCHEDULE.bytes,arrayBuffer:async()=>new ArrayBuffer(PRIVATE_SOCIAL_SCHEDULE.bytes)})}),null);
});
test("Social evidence consumers check owner access before retrieving private archive",()=>{
 for(const name of ["social-direct-handoff","social-manual-due","social-publishing-results"]){
  const s=readFileSync(new URL("../../functions/api/crm/"+name+".ts",import.meta.url),"utf8");
  const guard=s.indexOf("await requireOwner(request,env)"),load=s.indexOf("await loadPrivateSocialSchedule(env.EWM_MEDIA)");
  assert.ok(guard>=0&&load>guard,name);
  assert.match(s,/if\(!privateSchedule\)return/);
 }
 for(const name of ["studio-metricool-scheduled-evidence","owner-social-campaign-schedule","social-publishing-evidence"])assert.equal(existsSync(new URL("../../functions/"+name+".mjs",import.meta.url)),false);
});
