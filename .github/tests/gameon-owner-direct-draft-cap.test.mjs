import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {withinApprovedDraftCapacity} from "../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js";
test("Autonomous drafting keeps the owner-approved daily rate while total drafts are uncapped",()=>{
 assert.equal(withinApprovedDraftCapacity({total:56,today:20},120,20),false);
 assert.equal(withinApprovedDraftCapacity({total:56,today:19},120,20),true);
 assert.equal(withinApprovedDraftCapacity({total:120,today:0},120,20),true);
 assert.equal(withinApprovedDraftCapacity({total:5000,today:19},120,20),true);
});
test("Owner-direct finished-prospect handoff bypasses automated daily preparation and cumulative total",()=>{
 assert.equal(withinApprovedDraftCapacity({total:56,today:20},120,20,true),true);
 assert.equal(withinApprovedDraftCapacity({total:120,today:20},120,20,true),true);
 assert.equal(withinApprovedDraftCapacity({total:5000,today:20},120,20,true),true);
});
test("Owner exception is only propagated from the owner-authenticated route",()=>{
 const core=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js",import.meta.url),"utf8");
 const api=readFileSync(new URL("../../functions/api/crm/gameon-preview-import.ts",import.meta.url),"utf8");
 assert.ok(api.includes("requireOwner(request,env)"));
 assert.ok(api.includes('request.headers.get("origin")'));
 assert.ok(core.includes("packet.instruction_revision,true)"));
 assert.ok(core.includes("approvedTemplateScope(env,policy,campaign,plan,p,why,now,ownerDirect)"));
 assert.ok(core.includes("const maxTotal=Number(policy.max_new_drafts),maxToday=Number(policy.max_daily_drafts)"));
});