import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedCampaignScope,EWM_CAMPAIGN_AUTO_LIMITS} from "../../functions/campaign-autopilot-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("one example can authorise a bounded automatic campaign without per-message approvals",()=>{
 const sample={
  id:"d1",campaign_id:"c1",campaign_objective:"Free energy advice",campaign_cta:"https://energywithmark.com.au/",
  sector:"bakery",channel:"email",status:"held",campaign_status:"active",source_type:"public_business_source",
  follow_up_number:0,body_sha256:"a".repeat(64),contact_email:"office@example.com"
 };
 assert.equal(EWM_CAMPAIGN_AUTO_LIMITS.min_samples,1);
 assert.equal(EWM_CAMPAIGN_AUTO_LIMITS.max_daily_drafts,20);
 const approved=approvedCampaignScope([sample],new Date("2026-11-06T02:00:00.000Z"));
 assert.equal(approved.ok,true);
 assert.equal(approved.max_daily_drafts,20);
 assert.equal(approved.sample_ids.length,1);
 assert.equal(approvedCampaignScope([]).ok,false);
});
test("UI and backend permit one campaign approval but preserve active email connection and suppression",()=>{
 const ui=read("../../crm/acquisition/owner-outreach-decisions.mjs");
 const api=read("../../functions/api/crm/campaign-autopilot.ts");
 const worker=read("../../workers/energy-with-mark-follow-up/src/first-campaign-samples.js");
 const sender=read("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js");
 assert.doesNotMatch(ui,/Approve this campaign and start sending/);
 assert.match(ui,/Approve new campaign scope \(no immediate send\)/);
 assert.match(ui,/latestMatching\.length<1/);
 assert.match(api,/data\.samples\.length<1/);
 assert.match(api,/evaluateOutreachEligibility/);
 assert.match(api,/row\.contact_suppressed/);
 assert.match(worker,/if\(prepared>=1\)/);
 assert.match(sender,/warmupSendLimit/);
 assert.match(read("../../functions/outreach-warmup-policy.mjs"),/return {cap:20,status:/);
 assert.match(sender,/lark_mail_connection/);
});
test("unsubscribe action suppresses the same address across matching prospects and CRM people",()=>{
 const route=read("../../functions/api/acquisition-unsubscribe.ts");
 assert.match(route,/lower\(trim\(contact_email\)\)=\?/);
 assert.match(route,/lower\(trim\(email\)\)=\?/);
 assert.match(route,/contact_suppressed=1/);
 assert.match(route,/do_not_contact=1/);
 assert.match(route,/INSERT OR IGNORE INTO acquisition_events/);
 assert.match(route,/await env\.DB\.batch\(statements\)/);
 assert.match(route,/used_at=CURRENT_TIMESTAMP/);
});
