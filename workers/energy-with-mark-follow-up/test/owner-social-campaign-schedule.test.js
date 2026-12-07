import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {privateSocialSchedule,privateSocialTest} from "../../../.github/tests/private-social-schedule-audit.mjs";
const METRICOOL_SCHEDULED_SNAPSHOT=privateSocialSchedule?.metricool;
const OWNER_SOCIAL_CAMPAIGN_SCHEDULE=privateSocialSchedule?.ownerPlan;
import {reconcileOwnerSocialCampaign} from "../../../functions/owner-social-campaign-reconciliation.mjs";

privateSocialTest(test,"owner 20-slot November–December plan preserves route, times and references",()=>{
 const plan=OWNER_SOCIAL_CAMPAIGN_SCHEDULE;
 assert.equal(plan.timezone,"Australia/Melbourne");
 assert.equal(plan.records.length,20);
 assert.equal(plan.records.filter(r=>r.route==="native").length,12);
 assert.equal(plan.records.filter(r=>r.route==="metricool").length,8);
 const first=plan.records[0];
 assert.deepEqual([first.date,first.time,first.reference,first.route],
  ["2026-11-02","12:00","V123","native"]);
 assert.equal(plan.records.find(r=>r.reference==="Video115").date,"2026-11-29");
 assert.ok(Number.isInteger(plan.records.at(-1).metricool_post_id)); // exact original archive bytes are verified before testing
});

privateSocialTest(test,"all eight owner Metricool IDs and times match real pending provider data, not publication",()=>{
 const result=reconcileOwnerSocialCampaign(OWNER_SOCIAL_CAMPAIGN_SCHEDULE,METRICOOL_SCHEDULED_SNAPSHOT);
 assert.equal(result.total,20);
 assert.equal(result.metricool_scheduled,8);
 assert.equal(result.native_unverified,12);
 assert.equal(result.provider_mismatches,0);
 assert.equal(result.automatic_platform_actions,0);
 assert.ok(result.rows.every(r=>r.published_verified===false));
 assert.ok(result.rows.filter(r=>r.route==="native").every(r=>!r.scheduled_verified));
 assert.ok(result.rows.filter(r=>r.route==="metricool").every(r=>r.scheduled_verified));
});

privateSocialTest(test,"a changed provider date or missing post fails closed without altering owner calendar",()=>{
 const target=OWNER_SOCIAL_CAMPAIGN_SCHEDULE.records[1].metricool_post_id;
 const fake={...METRICOOL_SCHEDULED_SNAPSHOT,
  records:METRICOOL_SCHEDULED_SNAPSHOT.records.map(r=>r.id===target?
   {...r,date_time:"2026-11-03T11:00:00"}:r)};
 const result=reconcileOwnerSocialCampaign(OWNER_SOCIAL_CAMPAIGN_SCHEDULE,fake);
 assert.equal(result.metricool_scheduled,7);
 assert.equal(result.provider_mismatches,1);
 assert.equal(result.native_unverified,12);
 assert.equal(OWNER_SOCIAL_CAMPAIGN_SCHEDULE.records[1].time,"10:00");
});

test("owner CRM exposes plan as read-only, preserving all provider controls",async()=>{
 const r=async p=>readFile(new URL(p,import.meta.url),"utf8");
 const api=await r("../../../functions/api/crm/social-publishing-results.ts");
 const page=await r("../../../crm/social/published-results.mjs");
 assert.match(api,/owner_campaign_plan:ownerPlan/);
 assert.match(api,/reconcileOwnerSocialCampaign/);
 assert.match(api,/requireOwner/);
 assert.match(page,/Your 20-post campaign plan/);
 assert.match(page,/Native route · schedule not yet verified/);
 assert.match(page,/Scheduled at earlier Metricool check · current state unverified/);
 assert.doesNotMatch(page,/deleteScheduledPost|publishPost\(/);
});
