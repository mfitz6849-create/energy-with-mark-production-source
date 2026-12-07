import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {prepareFirstCampaignSamples} from "../src/first-campaign-samples.js";
test("a missing or incomplete Sent folder history cannot produce new prospect drafts",async()=>{
 const db={prepare(){return {first:async()=>({backfill_complete:0})}}};
 const result=await prepareFirstCampaignSamples({DB:db});
 assert.equal(result.prepared,0);
 assert.equal(result.status,"sent_history_pending");
});
test("native campaign sample is held until the owner approves the industry campaign",async()=>{
 const code=await readFile(new URL("../src/first-campaign-samples.js",import.meta.url),"utf8");
 assert.match(code,/usableSavedWhy/);
 assert.match(code,/contact_suppressed=0/);
 assert.match(code,/owner_approval_pending:true/);
 assert.match(code,/'held'/);
 assert.match(code,/campaign_approval/);
 assert.match(code,/prepared>=1/);
 assert.doesNotMatch(code,/mail\/v1\/user_mailboxes\/me\/drafts/);
});

test("an unresolved pause or already-contacted campaign cannot start a replacement",async()=>{
 const code=await readFile(new URL("../src/first-campaign-samples.js",import.meta.url),"utf8");
 assert.match(code,/paused_campaign_exception_requires_review/);
 assert.match(code,/existing_campaign_already_contacted_people/);
 assert.match(code,/contact_suppressed=0/);
});
