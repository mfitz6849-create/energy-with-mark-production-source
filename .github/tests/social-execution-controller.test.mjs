import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planSocialExecution} from "../../functions/social-execution-controller.mjs";
const h="a".repeat(64),h2="b".repeat(64);
const now=new Date("2026-11-08T00:00:00Z");
const post=(state,key=h,patch={})=>({batch_id:"3903db70-bdc7-4fc6-a681-8abc00000002",
 item_id:"3903db70-bdc7-4fc6-a681-8abc00000003",action_key:key,
 platform:"facebook",state,publish_at:"2026-11-18T00:00:00Z",...patch});
test("Only an owner-approved, unreported exact action may be offered for scheduling",()=>{
 const a=planSocialExecution([post("approved_awaiting_schedule"),post("awaiting_owner_approval",h2)],
  {now});
 assert.equal(a.counts.schedule,1);assert.equal(a.counts.owner,1);
 assert.equal(a.items.find(x=>x.category==="schedule").action,"schedule_exact_approved_item_once");
 assert.equal(a.automatic_provider_actions,false);
 assert.equal(a.automatic_content_approval,false);
});
test("Any saved schedule report must block a second scheduling attempt",()=>{
 const a=planSocialExecution([post("scheduled_reported_unverified")],{now});
 assert.equal(a.counts.schedule,0);assert.equal(a.counts.verify,1);
 assert.equal(a.items[0].already_reported,true);
 assert.equal(a.items[0].provider_verified,false);
});
test("Owner or Work reported publications cannot be called verified",()=>{
 const a=planSocialExecution([post("published_reported_unverified")],{now});
 assert.equal(a.items[0].action,"provider_publication_readback");
 assert.equal(a.counts.completed,0);
});
test("Only independent provider-confirmed published item is finished",()=>{
 const a=planSocialExecution([post("published_provider_confirmed",h,{provider_verified:true})],{now});
 assert.equal(a.counts.completed,1);assert.equal(a.counts.schedule,0);
});
test("Provider-scheduled items are only rechecked after due time",()=>{
 const a=planSocialExecution([post("scheduled_provider_confirmed")],{now});
 const b=planSocialExecution([post("scheduled_provider_confirmed")],{now:new Date("2026-11-19T00:00:00Z")});
 assert.equal(a.items[0].action,"wait_until_publish_time");
 assert.equal(b.items[0].action,"verify_publication_after_due");
});
test("Past approved time, held route and owner correction do not become fresh posting permissions",()=>{
 const a=planSocialExecution([
  post("approval_time_expired",h),
  post("publishing_route_blocked",h2,{platform:"instagram"}),
  post("producer_correction_requested","c".repeat(64),{platform:"tiktok"})
 ],{now});
 assert.equal(a.counts.schedule,0);assert.equal(a.counts.hold,2);
 assert.equal(a.counts.producer,1);
 assert.equal(a.items[0].category,"producer");
});
test("Same action_key cannot be dispatched twice, even if repeated in separate rows",()=>{
 const a=planSocialExecution([post("approved_awaiting_schedule"),post("approved_awaiting_schedule")],{now});
 assert.equal(a.items_total,1);assert.equal(a.counts.schedule,1);
});
test("Invalid, unrecognised or untrusted content never enters execution",()=>{
 const a=planSocialExecution([post("approved_awaiting_schedule","short"),
  post("approved_awaiting_schedule",h,{platform:"linkedin"}),
  post("unverified","c".repeat(64))],{now});
 assert.equal(a.items_total,0);
});
test("The authoritative CRM lifecycle and social UI consume one execution policy",()=>{
 const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
 const api=read("functions/api/crm/social-lifecycle.ts");
 const ui=read("crm/social/workflow-status.mjs");
 const worker=read("workers/energy-with-mark-follow-up/src/social-schedule-evidence-intake.js");
 assert.match(api,/planSocialExecution\(posts\)/);
 assert.match(api,/source:"production_d1_work_receipts_and_provider_readback_records"/);
 assert.match(ui,/Publishing follow-through/);
 assert.match(ui,/execution\.counts/);
 assert.match(worker,/connected_scheduler_reported_unverified/);
 assert.doesNotMatch(worker,/provider_verified:true/);
});
