import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {approvedCampaignScope,policyPermitsProspect,EWM_CAMPAIGN_AUTO_LIMITS} from "../../../functions/campaign-autopilot-policy.mjs";
import {prepareApprovedCampaignDrafts} from "../src/approved-campaign-drafts.js";
const sample=(id,email)=>({
 id,campaign_id:"campaign-A",campaign_objective:"Free business energy advice",
 campaign_cta:"https://energywithmark.com.au/",sector:"club",channel:"email",campaign_status:"active",
 status:"held",source_type:"public_business_source",follow_up_number:0,
 body_sha256:"a".repeat(64),contact_email:email
});
test("one owner approval stays inside one sector, offer and 30 days",()=>{
 const now=new Date("2026-11-01T23:00:00Z");
 const p=approvedCampaignScope([sample("1","a@club.test"),sample("2","b@club.test")],now);
 assert.equal(p.ok,true);
 assert.equal(p.sector,"club");
 assert.equal(p.max_daily_drafts,20);
 assert.equal(p.max_new_drafts,120);
 assert.equal(approvedCampaignScope([sample("1","a@club.test")]).ok,true);
 assert.equal(Date.parse(p.expires_at)-now.getTime(),30*86400000);
 assert.equal(approvedCampaignScope([sample("1","a@club.test"),{...sample("2","b@club.test"),sector:"industrial"}]).ok,false);
 assert.equal(approvedCampaignScope([sample("1","a@club.test"),sample("2","a@club.test")]).ok,false);
});
test("paused, expired or changed offer never authorises another contact",()=>{
 const p=approvedCampaignScope([sample("1","a@club.test"),sample("2","b@club.test")],new Date("2026-11-01T23:00:00Z"));
 const row={...p,status:"active",source_restriction:"public_business_source"};
 const company={sector:"club",source_type:"public_business_source"};
 const campaign={id:"campaign-A",status:"active",channel:"email",objective:p.objective,cta_url:p.cta_url};
 assert.ok(policyPermitsProspect(row,company,campaign,new Date("2026-11-02T00:00:00Z")));
 assert.ok(!policyPermitsProspect({...row,status:"paused"},company,campaign,new Date("2026-11-02T00:00:00Z")));
 assert.ok(!policyPermitsProspect(row,company,{...campaign,objective:"Different offer"},new Date("2026-11-02T00:00:00Z")));
 assert.ok(!policyPermitsProspect(row,company,campaign,new Date("2027-01-01T00:00:00Z")));
});
test("no policy table means no autonomous marketing drafts",async()=>{
 const db={prepare(){return{first:async()=>null}}};
 const r=await prepareApprovedCampaignDrafts({DB:db});
 assert.equal(r.status,"policy_schema_pending");
 assert.equal(r.created,0);
});
test("campaign generation and sender retain source/opt-out and exact hash gates",async()=>{
 const code=await readFile(new URL("../src/approved-campaign-drafts.js",import.meta.url),"utf8");
 const sender=await readFile(new URL("../src/acquisition-outreach.js",import.meta.url),"utf8");
 assert.match(code,/usableSavedWhy/);
 assert.match(code,/backfill_complete/);
 assert.match(code,/contact_suppressed=0/);
 assert.match(code,/campaign_policy_auto_release/);
 assert.match(sender,/campaign_policy_auto_release/);
 assert.match(sender,/message_hash_or_signature_changed/);
 assert.match(sender,/policy.status='active'/);
});

test("campaign autopilot pauses for delivery uncertainty, repeated opt-outs and expiry",async()=>{
 const worker=await readFile(new URL("../src/acquisition-outreach.js",import.meta.url),"utf8");
 const refill=await readFile(new URL("../src/approved-campaign-drafts.js",import.meta.url),"utf8");
 const endpoint=await readFile(new URL("../../../functions/api/crm/campaign-autopilot.ts",import.meta.url),"utf8");
 assert.match(worker,/if\(sendStarted&&policySchema\)/);
 assert.match(worker,/SET status='paused'/);
 assert.match(refill,/harm\?\.total\|\|0\)>=2/);
 assert.match(refill,/SET status='expired'/);
 assert.match(endpoint,/data\?\.action==="pause_campaign"/);
 assert.match(endpoint,/confirmed_sent/);
});

test("campaign authority must follow complete exact first-sample release",async()=>{
 const endpoint=await readFile(new URL("../../../functions/api/crm/campaign-autopilot.ts",import.meta.url),"utf8");
 assert.match(endpoint,/A campaign-level authority is written LAST/);
 assert.match(endpoint,/result\[result\.length-1\]/);
 assert.match(endpoint,/json_each\(\?\)/);
 assert.match(endpoint,/status='review_ready'/);
});
