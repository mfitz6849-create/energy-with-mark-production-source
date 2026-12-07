import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Owner discovery has one easy job page and optional fields, with campaign guidance only",()=>{
 const h=read("crm/acquisition/add-business/index.html"),js=read("crm/acquisition/add-business.mjs");
 for(const key of ["organization_name","website_url","business_email","contact_phone","address_text","locality","state","sector_hint","discovery_source","owner_notes","campaign_id"])
  assert.match(h,new RegExp('name="'+key+'"'));
 assert.match(h,/Save business &amp; start research/);
 assert.match(h,/Only the name is required/);
 assert.match(js,/campaign-directions/);
 assert.match(js,/owner-business-intake/);
 assert.match(js,/crypto\.randomUUID\(\)/);
 assert.doesNotMatch(js,/approve_campaign|authorize_outreach|campaign-autopilot|send_email|outreach_drafts/);
});
test("Research Records exposes Add Business, owner submissions and the existing full verified search",()=>{
 const h=read("crm/acquisition/advanced/index.html"),m=read("crm/acquisition/owner-business-records.mjs"),f=read("crm/shared/owner-front-door.mjs");
 assert.match(h,/id="owner-manual-records"/);
 assert.match(h,/href="\/crm\/acquisition\/add-business\/"/);
 assert.match(h,/id="acq-full-queue"/);
 assert.match(m,/owner-business-intake/);
 assert.match(f,/browse:\{title:"Research Records"/);
});
test("Owner discovery is NOT inserted into previously verified prospect, contact or outreach records",()=>{
 const api=read("functions/api/crm/owner-business-intake.ts"),sql=read("migrations/0032_owner_business_research_intake.sql");
 assert.match(api,/requireOwner/);
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/request\.headers\.get\("origin"\)/);
 assert.match(api,/contact_basis:"not_established"/);
 assert.match(api,/external_emails_sent:0/);
 assert.match(api,/campaign_assigned:false/);
 assert.match(api,/submission_token/);
 assert.match(api,/potential_existing_records/);
 assert.match(sql,/CREATE TABLE IF NOT EXISTS acquisition_owner_business_intake/);
 assert.match(sql,/linked_prospect_id TEXT REFERENCES acquisition_prospects/);
 assert.match(sql,/CHECK\(status IN \('pending_research','researching','identity_hold','research_complete','linked_existing'\)\)/);
 assert.doesNotMatch(api,/INSERT INTO acquisition_prospects|INSERT INTO acquisition_outreach_drafts|UPDATE acquisition_campaigns|mail.*send\(/);
});
test("Verified prospect browser preserves paged, read-only research access and only reads actual message history",()=>{
 const src=read("functions/api/crm/acquisition-workspace.ts"),ui=read("crm/acquisition/full-review-queue.mjs"),api=read("functions/api/crm/owner-business-intake.ts");
 assert.match(src,/view"\)==="research_queue"/);
 assert.match(src,/automatic_send:false/);
 assert.match(src,/legal_send_clearance_verified:false/);
 assert.match(ui,/Show outreach history/);
 assert.match(ui,/acq-queue-single/);
 assert.match(ui,/Back to research results/);
 assert.match(api,/acquisition_outreach_deliveries/);
 assert.match(api,/acquisition_events/);
 assert.match(api,/SELECT.*FROM acquisition_prospects/);
});
