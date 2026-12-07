import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("new first-contact draft is held until a separate explicit owner action",()=>{
 const api=read("../../functions/api/crm/acquisition-workspace.ts");
 const start=api.indexOf('if(action==="prepare_draft")');
 const end=api.indexOf('if(action==="schedule_reengagement_followup")',start);
 const part=api.slice(start,end);
 assert.ok(start>=0&&end>start,"prepare_draft action present");
 assert.match(part,/owner_approval_pending:true,prepared_not_authorised_to_send:true/);
 assert.match(part,/,'held',/);
 assert.match(part,/status:"held",approval_pending:true/);
 assert.doesNotMatch(part,/,'review_ready',/);
});

test("individual owner release checks unchanged body, contact restrictions and campaign readiness",()=>{
 const api=read("../../functions/api/crm/acquisition-workspace.ts");
 const start=api.indexOf('if(action==="approve_prepared_draft")');
 const end=api.indexOf('if(action==="prepare_draft")',start);
 const release=api.slice(start,end);
 assert.ok(start>=0&&end>start);
 for(const rule of [
  "owner_acknowledges_possible_automatic_send",
  "expected_body_sha256","owner_approval_pending",
  "d.status!==\"held\"","c.status!==\"active\"",
  "evaluateOutreachEligibility(p,c)",
  "acquisition_outreach_deliveries",
  "do_not_contact=1",
  "unsubscribed","declined","bounce","provider_blocked",
  "json_extract(eligibility_snapshot_json",
  "UPDATE acquisition_outreach_drafts SET status='review_ready'",
  "owner_acknowledged_worker_may_send:true",
  "mail_sent:false"
 ])assert.ok(release.includes(rule),rule);
 assert.doesNotMatch(release,/mailboxes\/me\/drafts|\/send\b/);
 assert.match(api,/request\.headers\.get\("origin"\)!==new URL\(request\.url\)\.origin/);
});

test("owner interface explicitly approves an exact message, never silently",()=>{
 const js=read("../../crm/acquisition/acquisition.js");
 const html=read("../../crm/acquisition/advanced/index.html");
 assert.match(js,/Prepare unsent draft for approval/);
 assert.match(js,/Held — owner message approval required/);
 assert.match(js,/Approve this exact message for possible sending/);
 assert.match(js,/window\.confirm\("Release the reviewed message/);
 assert.match(js,/action:"approve_prepared_draft"/);
 assert.match(js,/expected_body_sha256:x\.body_sha256/);
 assert.match(js,/owner_acknowledges_possible_automatic_send:true/);
 assert.match(js,/result\.mail_sent!==false/);
 assert.match(html,/New first-contact drafts stay held until you approve the exact message/);
 assert.match(html,/acquisition\.js\?v=20261030-draftapproval1/);
 assert.match(html,/Existing older ready drafts are not retroactively changed/);
});

test("scheduled sender still selects only explicitly released review_ready drafts in active campaigns",()=>{
 const worker=read("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js");
 assert.match(worker,/WHERE d\.status='review_ready' AND c\.status='active' AND c\.channel='email'/);
 assert.match(worker,/acquisitionDraftEligible\(row,now\)/);
 assert.match(worker,/crmContactStillEligible\(env,row,now\)/);
});
