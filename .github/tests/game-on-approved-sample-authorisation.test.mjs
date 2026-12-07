import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedCampaignScope} from "../../functions/campaign-autopilot-policy.mjs";
const source=(file)=>readFileSync(new URL(file,import.meta.url),"utf8");
const sample={
 id:"160fe538-c498-41fd-909c-c0d61880d8fb",
 campaign_id:"f6b74e38-48ae-472e-94ac-e4e8075f4102",
 campaign_objective:"Early energy review for Australian community sporting clubs",
 campaign_cta:"https://energywithmark.com.au/",
 sector:"club",channel:"email",campaign_status:"active",
 status:"review_ready",previous_explicit_owner_approval:true,
 source_type:"public_business_source",follow_up_number:0,
 body_sha256:"a".repeat(64),contact_email:"president@example.org"
};
test("A previously exact-approved Game On first email can define campaign scope without a duplicate draft",()=>{
 const p=approvedCampaignScope([sample],new Date("2026-11-09T00:00:00Z"));
 assert.equal(p.ok,true);
 assert.equal(p.sector,"club");
 assert.equal(p.max_new_drafts,120);
 assert.equal(p.max_daily_drafts,20);
 assert.equal(Date.parse(p.expires_at)-Date.parse(p.approved_at),30*86400000);
});
test("Pre-approved status without a verified explicit owner receipt is rejected",()=>{
 assert.equal(approvedCampaignScope([{...sample,previous_explicit_owner_approval:false}]).ok,false);
 assert.equal(approvedCampaignScope([{...sample,previous_explicit_owner_approval:undefined}]).ok,false);
 assert.equal(approvedCampaignScope([{...sample,status:"sent",previous_explicit_owner_approval:true}]).ok,false);
 assert.equal(approvedCampaignScope([{...sample,status:"held",previous_explicit_owner_approval:false}]).ok,true);
});
test("Reuse cannot borrow another sector, campaign, offer, follow-up or duplicate contact",()=>{
 const other={...sample,id:"other",contact_email:"other@example.org"};
 assert.equal(approvedCampaignScope([sample,{...other,sector:"industrial"}]).ok,false);
 assert.equal(approvedCampaignScope([sample,{...other,campaign_id:"different"}]).ok,false);
 assert.equal(approvedCampaignScope([sample,{...other,campaign_objective:"Other offer"}]).ok,false);
 assert.equal(approvedCampaignScope([sample,{...other,follow_up_number:1}]).ok,false);
 assert.equal(approvedCampaignScope([sample,{...other,contact_email:sample.contact_email}]).ok,false);
});
test("The queue includes only matching prior owner approval and excludes delivered samples",()=>{
 const code=source("../../functions/api/crm/campaign-approval-queue.ts");
 assert.match(code,/d\.status='review_ready' AND EXISTS/);
 assert.match(code,/approved\.idempotency_key='draft-release:'\|\|d\.id/);
 assert.match(code,/approved\.campaign_id=d\.campaign_id AND approved\.prospect_id=d\.prospect_id/);
 assert.match(code,/\$\.review_action'\)='explicit_owner_draft_release'/);
 assert.match(code,/lower\(json_extract\(approved\.details_json,'\$\.body_sha256'\)\)=lower\(d\.body_sha256\)/);
 assert.match(code,/NOT EXISTS \(SELECT 1 FROM acquisition_outreach_deliveries sent/);
 assert.match(code,/previously_approved:x\.status==="review_ready"/);
});
test("Campaign POST checks approval in the database, reuses it, and still requires a separate owner action",()=>{
 const api=source("../../functions/api/crm/campaign-autopilot.ts");
 assert.match(api,/confirm_autonomous_future_drafts!==true/);
 assert.match(api,/const previouslyApproved=row\.status==="review_ready"/);
 assert.match(api,/e\.idempotency_key=\? AND e\.campaign_id=\? AND e\.prospect_id=\?/);
 assert.match(api,/if\(s\.previous_explicit_owner_approval\)continue/);
 assert.match(api,/newReleaseIndices\.some/);
 assert.match(api,/reused_previous_approvals/);
 assert.match(api,/NOT EXISTS\(SELECT 1 FROM json_each\(\?\) j JOIN acquisition_outreach_deliveries/);
 assert.match(api,/marketing_sent:false/);
 const ui=source("../../crm/acquisition/campaigns.mjs");
 assert.match(ui,/Individually approved/);
 assert.match(ui,/Authorize this campaign outreach|Authorise this campaign outreach/);
 assert.match(ui,/await save\("authorize_outreach"/);
});
test("Game On's separate internal V2 handoff validates contact evidence but renders all email copy from the saved campaign template",()=>{
 const worker=source("../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js");
 assert.match(worker,/validateCompletedOutreach\(item,now\)/);
 assert.match(worker,/renderCampaignMessage\(campaign,p,autoEligible\?why\.fact:p\.verified_facts,unsub\)/);
 assert.match(worker,/const why=findVerifiedWhy\(item,p,now\)/);
 assert.match(worker,/if\(!autoEligible\)return \{status:"held",reason:"current_gameon_campaign_authorisation_unavailable"\}/);
 assert.match(worker,/const body=withApprovedEmailSignature\(rendered\?\.body\|\|""\)/);
 assert.match(worker,/subject=rendered\?\.subject/);
 assert.doesNotMatch(worker,/withApprovedEmailSignature\(checked\.body/);
 assert.match(worker,/status:"held",reason:"producer_verified_first_party_fact_missing"/);
 assert.match(worker,/status:"held",reason:"current_gameon_copy_incomplete"/);
});


test("Advanced campaign approval requires a saved-policy readback and never reauthorises an existing campaign",()=>{
 const ui=source("../../crm/acquisition/owner-outreach-decisions.mjs");
 const endpoint=source("../../functions/api/crm/campaign-autopilot.ts");
 assert.match(ui,/approveCampaign\.hidden=true/);
 assert.match(ui,/data\.policies\.find\(x=>x\.campaign_id===shown\[0\]\.campaign_id\)/);
 assert.match(ui,/canApprove=Boolean\(group&&shown\.length>=1&&!selectedPolicy\)/);
 assert.match(ui,/existing\.policies\.some\(p=>p\.campaign_id===latestMatching\[0\]\.campaign_id\)/);
 assert.match(ui,/Approve new campaign scope \(no immediate send\)/);
 assert.doesNotMatch(ui,/Approve this campaign and start sending/);
 assert.match(endpoint,/This campaign already has an authorisation\. It cannot silently be extended\./);
});
