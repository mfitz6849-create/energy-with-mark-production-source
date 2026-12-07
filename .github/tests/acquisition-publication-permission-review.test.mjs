import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluateCaseSpecificPublicationReview} from "../../functions/acquisition-eligibility-review-policy.mjs";
import {buildGrowthGuide} from "../../crm/acquisition/owner-growth-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const date=new Date("2026-10-29T21:06:00Z");
const sample={
 prospect_id:"11111111-1111-4111-8111-111111111111",
 source_checked_on:"2026-10-30",
 message_topic:"Offer an optional no-cost review of a workshop electricity bill and energy usage.",
 recipient_role_relevance:"The office operations role coordinates the workshop's energy bills and commercial supplier discussions.",
 publication_agreement_evidence:"This was visibly listed on the company's own official contact page for the relevant office.",
 source_visible_with_agreement:true,
 no_solicitation_notice:false,
 checked_suppression:true,
 confirmed_sender_unsubscribe:true,
 confirmed_no_automatic_sending:true
};
test("Melbourne morning case-specific owner review is admissible as owner evidence, not independent legal certification",()=>{
 const v=evaluateCaseSpecificPublicationReview(sample,date);
 assert.equal(v.ok,true);
 assert.equal(v.value.basis,"verified_business_relevance");
 assert.equal(v.value.automatic_send,false);
 assert.equal(v.value.independent_legal_verification,false);
});
test("general publication without role-specific purpose or agreement evidence stays on hold",()=>{
 for(const change of [
  {message_topic:"solar"},{recipient_role_relevance:"Relevant for business."},
  {publication_agreement_evidence:"Listed online"},{source_visible_with_agreement:false},
  {no_solicitation_notice:true},{checked_suppression:false},
  {confirmed_sender_unsubscribe:false},{confirmed_no_automatic_sending:false}
 ])assert.equal(evaluateCaseSpecificPublicationReview({...sample,...change},date).ok,false,JSON.stringify(change));
});
test("stale/future dated research and unexpected permission flags are refused",()=>{
 for(const change of [
  {source_checked_on:"2026-10-31"},{source_checked_on:"2026-01-02"},
  {contact_basis:"explicit_opt_in"},{marketing_consent:true},{prospect_id:"invalid"}
 ])assert.equal(evaluateCaseSpecificPublicationReview({...sample,...change},date).ok,false,JSON.stringify(change));
});
test("server refuses suppressed, opted-out, campaign-linked, stale, overlapping or drafted contacts",()=>{
 const api=read("../../functions/api/crm/acquisition-eligibility-review.ts");
 for(const text of ["requireOwner","isOwnerApplicationHost","request.headers.get(\"origin\")!==url.origin",
 "Number(p.contact_suppressed)!==0","p.campaign_id","p.contact_basis!==\"none\"",
 "do_not_contact=1","'unsubscribed','declined','bounce','provider_blocked'",
 "acquisition_outreach_drafts","contact_basis='verified_business_relevance'",
 "source_checked_at","readback","permission_reviewed","evidence_class"])
  assert.ok(api.includes(text),text);
 assert.match(api,/message_sent:false,campaign_activated:false,draft_created:false/);
 assert.match(api,/independent_legal_certification:false/);
 assert.doesNotMatch(api,/onRequestGet|\/send|mail:user_mailbox/);
});
test("owner page retains original import and campaign forms and requires explicit click",()=>{
 const page=read("../../crm/acquisition/advanced/index.html");
 const ui=read("../../crm/acquisition/eligibility-review.mjs");
 const guide=read("../../crm/acquisition/owner-growth-guide.mjs");
 const original=read("../../crm/acquisition/acquisition.js");
 for(const id of ["growth-legal-review","growth-legal-form","growth-legal-status","national-staged-import","campaign-form","prospect-form"])
  assert.ok(page.includes('id="'+id+'"'),id);
 assert.match(page,/https:\/\/www.acma.gov.au\/avoid-sending-spam/);
 assert.match(ui,/addEventListener\("submit"/);
 assert.match(ui,/\/api\/crm\/acquisition-eligibility-review/);
 assert.match(ui,/data\.message_sent!==false/);
 assert.match(ui,/data\.independent_legal_certification!==false/);
 assert.match(guide,/ewm:prospect-selected/);
 assert.match(original,/ewm:contact-basis-reviewed/);
});
test("same Melbourne date-only research record is not rejected as future",()=>{
 const record={
  id:"11111111-1111-4111-8111-111111111111",organization_name:"Example Workshop",sector:"business",
  state:"VIC",source_url:"https://example.com/about",source_checked_at:"2026-10-30T00:00:00.000Z",
  verified_facts:"The company operates a manufacturing workshop.",contact_email:"office@example.com",
  contact_role:"Operations",contact_basis:"none",contact_suppressed:0,
  contact_address_source_url:"https://example.com/contact",status:"needs_permission"
 };
 const results=buildGrowthGuide({
  prospects:[record],
  prospect_totals:{total:1,with_business_email:1,needs_permission:1},
  event_metrics:[],campaigns:[]
 },date);
 assert.equal(results.prospects[0].state,"permission");
 assert.equal(results.briefs[0].review_publication_pending,true);
 assert.equal(results.briefs[0].eligible_for_outreach,false);
});

test("prior draft lookup is valid SQLite and does not use reserved EXISTS alias",async()=>{
 const {DatabaseSync}=await import("node:sqlite");
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE acquisition_outreach_drafts(id TEXT,prospect_id TEXT);");
 const api=read("../../functions/api/crm/acquisition-eligibility-review.ts");
 const m=api.match(/SELECT 1 AS existing_draft FROM acquisition_outreach_drafts WHERE prospect_id=\? LIMIT 1/);
 assert.ok(m,"Use a safe nonreserved alias for existing-draft check");
 assert.equal(db.prepare(m[0]).get("prospect-1"),undefined);
 db.prepare("INSERT INTO acquisition_outreach_drafts VALUES (?,?)").run("draft-1","prospect-1");
 assert.equal(db.prepare(m[0]).get("prospect-1").existing_draft,1);
 db.close();
});

test("exact legacy imported club IDs can receive individual review without broadening arbitrary IDs",()=>{
 const v=evaluateCaseSpecificPublicationReview({...sample,prospect_id:"intake-research-89dad8700701cc6ca916721b65f29aa7"},date);
 assert.equal(v.ok,true);
 assert.equal(v.value.id,"intake-research-89dad8700701cc6ca916721b65f29aa7");
 for(const id of ["intake-research-fake","intake-research-89dad8700701cc6ca916721b65f29aa7' OR 1=1","external:bad-id"])
  assert.equal(evaluateCaseSpecificPublicationReview({...sample,prospect_id:id},date).ok,false);
});
