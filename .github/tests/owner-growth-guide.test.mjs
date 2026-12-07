import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildGrowthGuide} from "../../crm/acquisition/owner-growth-policy.mjs";

const now=new Date("2026-10-30T01:00:00Z");
const row=(over={})=>({
 id:"11111111-1111-4111-8111-111111111111",
 organization_name:"Example Bakery",sector:"business",state:"VIC",
 source_url:"https://example-bakery.test/about",source_checked_at:"2026-10-29",
 verified_facts:"The bakery has an operating production kitchen.",
 source_type:"public_business_source",contact_email:"hello@example-bakery.test",
 contact_basis:"none",status:"researched",contact_suppressed:0,...over
});
const source=(rows=[row()],extra={})=>({
 prospects:rows,
 prospect_totals:{total:150,with_business_email:75,needs_permission:50,displayed:rows.length,display_limit:200},
 event_metrics:[],campaigns:[],...extra
});
test("evidence-backed prospect with a public email remains on contact permission hold",()=>{
 const g=buildGrowthGuide(source(),now);
 assert.equal(g.verified,true);
 assert.equal(g.prospects[0].state,"permission");
 assert.equal(g.prospects[0].legally_send_cleared,false);
 assert.equal(g.metrics.find(x=>x.label==="Legally send-cleared prospects").value,null);
 assert.ok(g.warnings.some(x=>x.includes("not legally certify")));
});
test("even an evidence-supported basis is owner legal-review work, not automatic consent",()=>{
 const record=row({contact_basis:"verified_business_relevance",contact_evidence:"published role in original source",
   contact_role:"Operations",contact_address_source_url:"https://example-bakery.test/contact",
   contact_expectation_evidence:"Business energy related requests are relevant to operations."});
 const g=buildGrowthGuide(source([record]),now);
 assert.equal(g.prospects[0].state,"review");
 assert.equal(g.prospects[0].legally_send_cleared,false);
 assert.equal(g.briefs[0].eligible_for_outreach,false);
 assert.ok(g.briefs[0].how.some(x=>x.includes("lawful")));
});
test("suppression outranks all commercial and contact evidence",()=>{
 const record=row({contact_suppressed:1,contact_basis:"explicit_opt_in",contact_evidence:"customer request"});
 const g=buildGrowthGuide(source([record]),now);
 assert.equal(g.prospects[0].state,"hold");
 assert.equal(g.briefs[0].sample,null);
 assert.match(g.briefs[0].what,/restriction/);
});
test("missing or old source is not offered as a verified marketing fact",()=>{
 const old=buildGrowthGuide(source([row({source_checked_at:"2026-03-01"})]),now);
 assert.equal(old.prospects[0].state,"research");
 assert.equal(old.prospects[0].verified_fact,null);
 const noSource=buildGrowthGuide(source([row({source_url:"http://localhost/private"})]),now);
 assert.equal(noSource.prospects[0].state,"research");
 assert.equal(noSource.prospects[0].source_url,null);
});
test("all owner research briefs answer Who What Where When Why How and finish-line",()=>{
 const g=buildGrowthGuide(source(),now);
 const a=g.briefs[0];
 for(const field of ["who","what","where","when","why","finished"])assert.ok(a[field].length>15,field);
 assert.ok(a.how.length>=4);
 assert.ok(a.questions.length>=3);
 assert.equal(a.eligible_for_outreach,false);
 assert.match(a.when,/No outreach date/);
});
test("source limits, null clearance and outcomes are not a sales conversion claim",()=>{
 const data=source([row()],{campaigns:[{status:"active"}],
  event_metrics:[{event_type:"message_sent",evidence_class:"provider_confirmed",total:3},
  {event_type:"reply_received",evidence_class:"customer_confirmed",total:1}]});
 const g=buildGrowthGuide(data,now);
 assert.equal(g.reported_provider_sends_30d,3);
 assert.equal(g.reported_customer_replies_30d,1);
 assert.ok(g.warnings.some(x=>x.includes("200-record")));
 assert.ok(g.warnings.some(x=>x.includes("Production Worker")));
 assert.equal(g.outreach_permitted_by_guide,false);
});
test("unavailable source is not an empty or send-ready list",()=>{
 const g=buildGrowthGuide(null,now);
 assert.equal(g.verified,false);
 assert.equal(g.outreach_permitted_by_guide,false);
 assert.equal(g.metrics.length,0);
 assert.ok(g.warnings.length);
});
test("guide reads prospects and allows only explicit research-only contact evidence submission",()=>{
 const html=readFileSync(new URL("../../crm/acquisition/advanced/index.html",import.meta.url),"utf8");
 const guide=readFileSync(new URL("../../crm/acquisition/owner-growth-guide.mjs",import.meta.url),"utf8");
 const original=readFileSync(new URL("../../crm/acquisition/acquisition.js",import.meta.url),"utf8");
 assert.match(html,/id="growth-owner-guide"/);
 assert.match(html,/id="growth-advanced-tools"/);
 assert.match(html,/id="national-master"/);
 assert.match(html,/id="national-evidence"/);
 assert.match(html,/id="prospect-form"/);
 assert.match(html,/id="campaign-form"/);
 assert.match(html,/id="research-csv-file"/);
 assert.match(guide,/\/api\/crm\/acquisition-workspace/);
 assert.match(guide,/credentials:"same-origin"/);
 const writes=guide.match(/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/g)||[];
 assert.deepEqual(writes,['method:"POST"']);
 assert.match(guide,/contactForm\?\.addEventListener\("submit",async event=>/);
 assert.match(guide,/fetch\("\/api\/crm\/acquisition-contact-review",\{\s+method:"POST"/);
 assert.match(guide,/data\.marketing_permission!=="not_established"\|\|data\.email_sent!==false\|\|data\.campaign_created!==false/);
 const contact=readFileSync(new URL("../../functions/api/crm/acquisition-contact-review.ts",import.meta.url),"utf8");
 assert.match(contact,/contact_basis='none'/);
 assert.match(contact,/campaign_id IS NULL AND contact_suppressed=0/);
 assert.match(contact,/NOT EXISTS\(SELECT 1 FROM acquisition_outreach_drafts/);
 assert.match(original,/ewm:acquisition-loaded/);
 assert.match(original,/set_campaign_status/);
});

test("source-specific unsent opening contains only saved recent business facts",()=>{
 const fresh=buildGrowthGuide(source(),now);
 assert.match(fresh.briefs[0].sample,/operating production kitchen/);
 assert.match(fresh.briefs[0].sample,/Unsent wording idea.*CHECK THE SOURCE FIRST/);
 assert.match(fresh.briefs[0].sample,/Australian businesses/);
 assert.doesNotMatch(fresh.briefs[0].sample,/\.\./);
 const stale=buildGrowthGuide(source([row({source_checked_at:"2025-01-01"})]),now);
 assert.equal(stale.briefs[0].sample,null);
 assert.ok(fresh.warnings.some(x=>x.includes("national research master is not independently synchronized")));
});
