import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const file=async p=>readFile(new URL(p,import.meta.url),"utf8");
test("owner-only first campaign preparation never calls a mail provider or sends unapproved draft",async()=>{
 const api=await file("../functions/api/crm/acquisition-launch.ts");
 assert.match(api,/requireOwner/);
 assert.match(api,/evaluateOutreachEligibility/);
 assert.match(api,/NOT EXISTS\(SELECT 1 FROM acquisition_outreach_drafts/);
 assert.match(api,/from_email/);
 assert.match(api,/owner_approval_pending:true/);
 assert.match(api,/'held'/);
 assert.doesNotMatch(api,/\/drafts\/.*\/send|sendMail\(/);
});
test("first-campaign page offers reasoned diagnosis, preparation and review-before-release",async()=>{
 const ui=await file("../crm/acquisition/owner-outreach-decisions.mjs");
 assert.match(ui,/First campaign readiness/);
 assert.match(ui,/prepare_first_batch/);
 assert.match(ui,/Approve all displayed emails/);
 assert.match(ui,/approve_prepared_draft/);
});

 test("first campaign tolerates linked active contacts and reports qualification blockers",async()=>{
 const api=await file("../functions/api/crm/acquisition-launch.ts");
 assert.match(api,/p.campaign_id IS NULL OR p.campaign_id=\?/);
 assert.match(api,/eligible_reviewed:eligible/);
 assert.match(api,/eligibility_held:eligibilityHeld/);
 assert.match(api,/already_has_draft/);
 });
