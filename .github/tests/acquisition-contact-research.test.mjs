import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateContactResearch} from "../../functions/contact-research-review-policy.mjs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const sample={
 prospect_id:"11111111-1111-4111-8111-111111111111",
 contact_email:"office@example-business.test",contact_role:"Office and customer enquiries",
 address_source_url:"https://example-business.test/contact",
 publication_evidence:"The original business contact page lists this address for general office enquiries.",
 source_checked_on:"2026-10-30",reviewed_publication:true,no_solicitation_notice:false,understand_not_permission:true
};
const at=new Date("2026-10-29T21:06:00Z");
test("checked Melbourne-day public business address stays research-only",()=>{
 const v=validateContactResearch(sample,at);
 assert.equal(v.ok,true);
 assert.equal(v.value.contact_basis,"none");
 assert.equal(v.value.send_clearance,false);
 assert.equal(v.value.email,"office@example-business.test");
});
test("future, stale, missing and non-HTTPS source pages are held",()=>{
 assert.equal(validateContactResearch({...sample,source_checked_on:"2026-10-31"},at).ok,false);
 assert.equal(validateContactResearch({...sample,source_checked_on:"2026-01-01"},at).ok,false);
 assert.equal(validateContactResearch({...sample,address_source_url:"http://example-business.test/contact"},at).ok,false);
 assert.equal(validateContactResearch({...sample,address_source_url:"https://localhost/contact"},at).ok,false);
});
test("missing explicit no-solicitation review and not-permission confirmation are held",()=>{
 assert.equal(validateContactResearch({...sample,no_solicitation_notice:true},at).ok,false);
 assert.equal(validateContactResearch({...sample,reviewed_publication:false},at).ok,false);
 assert.equal(validateContactResearch({...sample,understand_not_permission:false},at).ok,false);
 assert.equal(validateContactResearch({...sample,publication_evidence:"Business address"},at).ok,false);
});
test("no unexpected request fields or invalid identity can enter review",()=>{
 assert.equal(validateContactResearch({...sample,marketing_consent:true},at).ok,false);
 assert.equal(validateContactResearch({...sample,prospect_id:"invalid"},at).ok,false);
 assert.equal(validateContactResearch({...sample,contact_email:"not an address"},at).ok,false);
});
test("existing original prospect cannot be silently overwritten or moved into mailing",()=>{
 const api=read("../../functions/api/crm/acquisition-contact-review.ts");
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/requireOwner/);
 assert.match(api,/request\.headers\.get\("origin"\)!==url\.origin/);
 assert.match(api,/Number\(prior\.contact_suppressed\)===1/);
 assert.match(api,/prior\.campaign_id/);
 assert.match(api,/prior\.contact_basis!=="none"/);
 assert.match(api,/This business already has a recorded address/);
 assert.match(api,/lower\(contact_email\)=\?/);
 assert.match(api,/acquisition_outreach_drafts/);
 assert.match(api,/contact_basis='none'/);
 assert.match(api,/status='needs_permission'/);
 assert.match(api,/marketing_permission:"not_established"/);
 assert.match(api,/email_sent:false,campaign_created:false,customer_contacted:false/);
 assert.doesNotMatch(api,/mail:user_mailbox|\/send|campaigns SET status='active'/);
});
test("owner guide exposes simple research-only form and refreshes original CRM after save",()=>{
 const page=read("../../crm/acquisition/advanced/index.html");
 const guide=read("../../crm/acquisition/owner-growth-guide.mjs");
 const policy=read("../../crm/acquisition/owner-growth-policy.mjs");
 const original=read("../../crm/acquisition/acquisition.js");
 assert.match(page,/id="growth-contact-research-form"/);
 assert.match(page,/no_solicitation_notice/);
 assert.match(page,/understand_not_permission/);
 assert.match(guide,/\/api\/crm\/acquisition-contact-review/);
 assert.match(guide,/marketing_permission!=="not_established"/);
 assert.match(guide,/ewm:research-contact-reviewed/);
 assert.match(policy,/contact_research_pending:/);
 assert.match(original,/document\.addEventListener\("ewm:research-contact-reviewed"/);
 assert.match(page,/id="national-staged-start"/);
});

test("owner-imported source research text IDs are allowed only in exact existing format",()=>{
 const originalId="intake-research-89dad8700701cc6ca916721b65f29aa7";
 const result=validateContactResearch({...sample,prospect_id:originalId},at);
 assert.equal(result.ok,true);
 assert.equal(result.value.id,originalId);
 assert.equal(result.value.send_clearance,false);
 assert.equal(validateContactResearch({...sample,prospect_id:"intake-research-xyz"},at).ok,false);
 assert.equal(validateContactResearch({...sample,prospect_id:"intake-research-89dad8700701cc6ca916721b65f29aa7' OR 1=1 --"},at).ok,false);
});
