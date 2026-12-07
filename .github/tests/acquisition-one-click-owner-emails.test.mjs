import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const ui=read("../../crm/acquisition/owner-outreach-decisions.mjs");
const html=read("../../crm/acquisition/advanced/index.html");
const css=read("../../crm/acquisition/owner-outreach-decisions.css");
const backend=read("../../functions/api/crm/acquisition-workspace.ts");
const policy=read("../../functions/acquisition-eligibility-review-policy.mjs");

test("the owner sees the full exact email and approves with one explicit click",()=>{
 assert.match(ui,/owner-outreach-full-email/);
 assert.match(ui,/d\.body\|\|"Message unavailable"/);
 assert.match(ui,/To: /);
 assert.match(ui,/Subject: /);
 assert.match(ui,/Approve this exact email for possible automatic sending/);
 assert.match(ui,/approve\.addEventListener\("click"/);
 assert.doesNotMatch(ui,/window\.confirm\(|type="checkbox"|check\.checked|details\.open/);
 assert.match(css,/min-height:50px/);
 assert.match(css,/owner-outreach-full-email/);
});
test("the single decision retains the exact version and explicit future-send acknowledgement",()=>{
 assert.match(ui,/action:"approve_prepared_draft"/);
 assert.match(ui,/draft_id:d\.id/);
 assert.match(ui,/expected_body_sha256:d\.body_sha256/);
 assert.match(ui,/owner_acknowledges_possible_automatic_send:true/);
 assert.match(ui,/response\.status!=="review_ready"/);
 assert.match(ui,/response\.mail_sent!==false/);
 assert.match(ui,/Approval may allow the authorised sending service/);
 assert.match(ui,/Sending is not assumed/);
 assert.doesNotMatch(ui,/action:"prepare_draft"|create_campaign|send_now|publish_now/);
});
test("server remains the authority for exact recipient, consent, suppression, duplicates and delivery",()=>{
 assert.match(backend,/if\(action==="approve_prepared_draft"\)/);
 assert.match(backend,/withApprovedEmailSignature/);
 assert.match(backend,/evaluateOutreachEligibility\(p,c\)/);
 assert.match(backend,/owner_acknowledges_possible_automatic_send!==true/);
 assert.match(backend,/personHold\|\|eventHold/);
 assert.match(backend,/Another message is already awaiting delivery/);
 assert.match(backend,/NOT EXISTS\(SELECT 1 FROM acquisition_outreach_deliveries/);
 assert.match(backend,/status:"review_ready",approved_by_owner:true/);
 assert.match(backend,/mail_sent:false/);
 assert.match(policy,/independent_legal_verification:false/);
});
test("Find Customers prioritises the decision inbox and keeps ordinary research optional",()=>{
 assert.ok(html.indexOf('data-ewm-open="campaigns"')<html.indexOf('data-ewm-open="contact"'));
 assert.match(html,/<details class="ewm-research-tools">/);
 assert.match(html,/data-ewm-open="browse"/);
 assert.match(html,/data-ewm-open="progress"/);
 assert.match(html,/data-ewm-open="businesses"/);
 assert.match(html,/id="owner-outreach-decisions"/);
 assert.match(html,/owner-outreach-decisions\.mjs\?v=20261031-one-click2/);
 assert.match(html,/owner-outreach-decisions\.css\?v=20261031-one-click2/);
 assert.match(html,/All tools and records/);
});
test("held and uncertain records cannot be represented as approved",()=>{
 assert.match(ui,/d\.status!=="held"/);
 assert.match(ui,/d\.delivery_status/);
 assert.match(ui,/d\.campaign_status!=="active"/);
 assert.match(ui,/snapshot\.owner_approval_pending===true/);
 assert.match(ui,/No prepared emails requiring approval/);
 assert.match(ui,/The system cannot confirm whether any emails require approval/);
 assert.match(html,/possible automatic sending later/);
});
