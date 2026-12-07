import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("protected production audit reports genuine D1 draft counts and source-ID readback",()=>{
 const api=read("../../functions/api/crm/acquisition-production-audit.ts");
 const source=read("../../functions/api/crm/national-research-sync.ts");
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/requireOwner/);
 assert.match(api,/cache-control":"private, no-store/);
 assert.match(api,/COUNT\(\*\) AS total_drafts/);
 assert.match(api,/older_ready_without_individual_release/);
 assert.match(api,/older_ready_in_active_campaigns/);
 assert.match(api,/provider_confirmed_sends/);
 assert.match(api,/customer_confirmed_replies/);
 assert.match(api,/scheduled_production_worker_enabled:"not_independently_verified"/);
 assert.match(api,/owner_session_database_readback:true/);
 assert.match(source,/staged_total:619/);
 assert.match(source,/exact_id_and_name_verified:present/);
});
test("older unapproved drafts can only be held by an explicit owner action",()=>{
 const api=read("../../functions/api/crm/acquisition-production-audit.ts");
 for(const s of [
 "request.headers.get(\"origin\")!==url.origin",
 "hold_unreleased_older_drafts",
 "owner_confirms_hold",
 "UPDATE acquisition_outreach_drafts AS d SET status='held'",
 "draft-release:",
 "NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries",
 "$.owner_approval_pending",
 "$.legacy_reapproval_required"
 ])assert.ok(api.includes(s),s);
 assert.doesNotMatch(api,/onRequestDelete|\/mailboxes\/me\/drafts\/.*send|status='active'.*UPDATE acquisition_campaigns/);
});
test("owner sees actual source import and all older draft risk before choosing to hold",()=>{
 const html=read("../../crm/acquisition/advanced/index.html");
 const ui=read("../../crm/acquisition/production-audit.mjs");
 assert.match(html,/id="acq-production-audit"/);
 assert.match(html,/id="acq-audit-hold"/);
 assert.match(html,/id="national-staged-start"/);
 assert.match(ui,/\/api\/crm\/national-research-sync/);
 assert.match(ui,/\/api\/crm\/acquisition-production-audit/);
 assert.match(ui,/window\.confirm\("Hold "/);
 assert.match(ui,/owner_confirms_hold:true/);
 assert.match(ui,/owner_session_database_readback!==true/);
 assert.match(ui,/client|readJSON/);
 assert.doesNotMatch(ui,/setInterval|setTimeout/);
});
test("legacy held follow-ups require a separate contextual review rather than an ineffective approval button",()=>{
 const acquisition=read("../../crm/acquisition/acquisition.js");
 assert.match(acquisition,/heldLegacyFollowup/);
 assert.match(acquisition,/Number\(x\.follow_up_number\|\|0\)>0/);
 assert.match(acquisition,/Older follow-up held/);
 assert.match(acquisition,/ewm:acquisition-audit-changed/);
 const importer=read("../../crm/acquisition/national-staged-import.mjs");
 assert.match(importer,/ewm:national-research-imported/);
});
