import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {withinApprovedDraftCapacity} from "../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("Owner-direct send-ready handoff has no cumulative draft ceiling",()=>{
 for(const n of [0,119,120,121,1000,5000])assert.equal(withinApprovedDraftCapacity({total:n,today:20},120,20,true),true);
});
test("Autonomous drafting obeys the daily rate regardless of cumulative count",()=>{
 for(const n of [120,121,1000,5000])assert.equal(withinApprovedDraftCapacity({total:n,today:19},120,20,false),true);
 assert.equal(withinApprovedDraftCapacity({total:5000,today:20},120,20,false),false);
});
test("Both automated preparation paths ignore legacy campaign total",()=>{
 for(const f of ["../../workers/energy-with-mark-follow-up/src/approved-campaign-drafts.js","../../workers/energy-with-mark-follow-up/src/gameon-club-recovery.js"]){
  const s=read(f);assert.ok(s.includes("max_daily_drafts"));
  assert.ok(!s.includes("max_new_drafts)-Number(usage"));
 }
});
test("Owner display clearly reports uncapped prepared drafts",()=>{
 const ui=read("../../crm/acquisition/campaigns.mjs");
 assert.ok(ui.includes("no cumulative prepared-draft limit"));
 assert.ok(!ui.includes("outreach_authority_total_limit||"));
});
test("Outbound sender warmup remains unchanged",()=>{
 assert.ok(read("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js").includes("warmupSendLimit"));
 assert.ok(read("../../workers/energy-with-mark-follow-up/src/manual-webmail-outreach.js").includes("warmupSendLimit"));
});
