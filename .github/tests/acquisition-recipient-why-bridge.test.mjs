import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reviewRecipientWhy,usableSavedWhy,validateRecipientWhyFact} from "../../functions/acquisition-why-policy.mjs";
import {createPersonalizedDraft} from "../../functions/acquisition-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const now=new Date("2026-10-30T07:00:00Z");
const uuid="11111111-1111-4111-8111-111111111111";
const data={prospect_id:uuid,fact:"The bakery makes fresh bread and pastries on site",
 source_url:"https://example.com/facilities",source_checked_on:"2026-10-30",
 checked_exact_source:true,confirmed_fact_not_guess:true,confirm_research_only:true};
test("one suitable checked fact is owner-reported research only",()=>{
 const out=reviewRecipientWhy(data,now);
 assert.equal(out.ok,true);
 assert.equal(out.value.fact,data.fact);
 for(const change of [
  {checked_exact_source:false},{confirmed_fact_not_guess:false},{confirm_research_only:false},
  {source_checked_on:"2026-10-31"},{source_checked_on:"2026-02-01"},
  {source_url:"http://example.com/facilities"},{marketing_permission:true}
 ])assert.equal(reviewRecipientWhy({...data,...change},now).ok,false,JSON.stringify(change));
});
test("research and conjecture cannot be used as the personal Why",()=>{
 for(const fact of ["Research ID NAT-00001 — The baker operates in Victoria",
  "The club may get a battery rebate next year",
  "The workshop could save $9000 a year",
  "The business only lists contact details",
  "The original research dossier needs checking before sending"
 ])assert.equal(validateRecipientWhyFact(fact).ok,false,fact);
});
test("saved fact must remain fresh and tied to exactly its original owner-reviewed source",()=>{
 const p={id:uuid,source_url:data.source_url};
 const detail={kind:"checked_outreach_reason_v1",fact:data.fact,source_url:data.source_url,
  source_checked_on:data.source_checked_on,research_only:true,owner_checked:true,marketing_permission_granted:false};
 assert.equal(usableSavedWhy(detail,p,now).fact,data.fact);
 assert.equal(usableSavedWhy({...detail,marketing_permission_granted:true},p,now),null);
 assert.equal(usableSavedWhy({...detail,source_checked_on:"2026-02-01"},p,now),null);
 assert.equal(usableSavedWhy(detail,{...p,source_url:"https://example.com/elsewhere"},now),null);
});
test("five questions use a checked email fact and never copy source dossier metadata",()=>{
 const p={id:uuid,organization_name:"Sample Bakery",sector:"business",source_type:"public_business_source",
  verified_facts:"Research ID NAT-00001 — This internal source is not for a customer email.",
  outreach_why_fact:data.fact};
 const c={cta_url:"https://energywithmark.com.au/calculator/",status:"active",channel:"email"};
 const msg=createPersonalizedDraft(p,c,"https://energywithmark.com.au/api/acquisition-unsubscribe?token=test");
 assert.match(msg.body,/bakery makes fresh bread and pastries on site/);
 assert.doesNotMatch(msg.body,/NAT-00001|internal source/);
 assert.equal(msg.quality.source_specific_reason_separately_reviewed,true);
 assert.equal(msg.quality.individual_owner_approval_required,true);
});
test("owner API does not change original research or permit outreach",()=>{
 const api=read("../../functions/api/crm/acquisition-why-review.ts");
 const main=read("../../functions/api/crm/acquisition-workspace.ts");
 for(const x of ["requireOwner","isOwnerApplicationHost","request.headers.get(\"origin\")!==url.origin",
  "research_logged","why-source:","marketing_permission_granted:false,draft_created:false,email_sent:false",
  "acquisition_outreach_drafts"])assert.ok(api.includes(x),x);
 assert.doesNotMatch(api,/UPDATE acquisition_prospects SET|INSERT INTO acquisition_outreach_drafts|UPDATE acquisition_campaigns/);
 assert.match(main,/usableSavedWhy\(evidence,p\)/);
 assert.match(main,/ORDER BY rowid DESC LIMIT 1/);
 assert.match(main,/outreach_why_fact:sourceReason\.fact/);
 assert.match(main,/owner_approval_pending:true,prepared_not_authorised_to_send:true/);
});
test("existing owner page supports personal reason with separate source check and no send action",()=>{
 const page=read("../../crm/acquisition/advanced/index.html");
 const ui=read("../../crm/acquisition/recipient-why.mjs");
 const guide=read("../../crm/acquisition/owner-growth-guide.mjs");
 const policy=read("../../crm/acquisition/owner-growth-policy.mjs");
 for(const id of ["growth-recipient-why","growth-why-form","growth-why-source",
   "growth-why-status","growth-why-copy","growth-legal-form"])assert.ok(page.includes('id="'+id+'"'),id);
 assert.match(ui,/\/api\/crm\/acquisition-why-review/);
 assert.match(ui,/window|new CustomEvent\("ewm:recipient-why-saved"\)/);
 assert.match(ui,/ewm:acquisition-queue-select/);
 assert.match(ui,/ewm:prospect-selected/);
 assert.match(guide,/Check a personal reason for this business/);
 assert.match(policy,/source_type:p\.source_type/);
 assert.doesNotMatch(ui,/\/send\b|status='active'/);
});
