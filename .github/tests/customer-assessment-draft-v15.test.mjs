import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {draftEligibilityFromBrief,draftItemFromBrief,evidenceStages} from "../../crm/customers/customer-draft-prep.mjs";
import {makePrintableDraft} from "../../crm/assessment-draft.mjs";
const read=async path=>readFile(new URL("../../"+path,import.meta.url),"utf8");
const baseBrief={
 schema:"ewm-assessment-evidence-brief/v1",
 record:{enquiry_id:"11111111-1111-4111-8111-111111111111",reference:"EWM-SYNTHETIC-ONLY",status:"new",identity_review_required:false},
 customer:{name:"Fictional Bakery",do_not_contact:false,bill_storage_consent:true,service_response_consent:true},
 assessment_readiness:{opportunity_stage:"assessment_preparing"},
 site:{name:"Test Shop",state_or_territory:"VIC"},
 source_documents:[{id:"synthetic-bill",sha256:"a".repeat(64)}],
 bill_review:{reviewed_source_count:1},
 calculator_and_tariff_inputs:{available_in_this_record:true}
};
const figures={
 annual_bill_aud:"6000",annual_usage_kwh:"15000",solar_kw:"10",battery_kwh:"0",
 savings_low_aud:"1300",savings_high_aud:"2200",cost_low_aud:"9500",cost_high_aud:"12500",
 evidence:"bill_reviewed",evidence_note:"Owner checked the entire test bill before entering annual cost.",
 assumptions:"Installed costs and expected daytime use still need installer confirmation.",
 recommendation:"Review the verified tariff and roof suitability before an installer quote.",
 owner_checked:true
};
test("owner draft is gated by source review, identity and case status",()=>{
 assert.equal(draftEligibilityFromBrief(baseBrief).allowed,true);
 assert.equal(draftEligibilityFromBrief({...baseBrief,source_documents:[]}).allowed,false);
 assert.equal(draftEligibilityFromBrief({...baseBrief,customer:{...baseBrief.customer,service_response_consent:false}}).allowed,false);
 assert.equal(draftEligibilityFromBrief({...baseBrief,customer:{...baseBrief.customer,bill_storage_consent:false}}).allowed,false);
 assert.equal(draftEligibilityFromBrief({...baseBrief,bill_review:{reviewed_source_count:0}}).allowed,false);
 assert.equal(draftEligibilityFromBrief({...baseBrief,record:{...baseBrief.record,identity_review_required:true}}).allowed,false);
 assert.equal(draftEligibilityFromBrief({...baseBrief,customer:{...baseBrief.customer,do_not_contact:true}}).allowed,false);
 assert.equal(draftEligibilityFromBrief({...baseBrief,assessment_readiness:{opportunity_stage:"closed"}}).allowed,false);
 assert.equal(draftEligibilityFromBrief({}).allowed,false);
 assert.equal(evidenceStages(baseBrief).bill.recorded,true);
 assert.equal(evidenceStages(baseBrief).review.recorded,true);
 assert.equal(evidenceStages(baseBrief).input.recorded,true);
 assert.match(evidenceStages(baseBrief).input.text,/unverified/);
});
test("existing three-page internal draft engine is reused, never creates a customer send",()=>{
 const item=draftItemFromBrief(baseBrief);
 assert.equal(item.id,baseBrief.record.enquiry_id);
 assert.equal(item.reference,baseBrief.record.reference);
 assert.equal(item.bill_documents.length,1);
 const report=makePrintableDraft(item,figures);
 assert.equal(report.ok,true);
 assert.match(report.html,/INTERNAL DRAFT/);
 assert.match(report.html,/NOT A QUOTE/);
 assert.match(report.html,/Fictional Bakery/);
 assert.match(report.html,/A ten-year comparison/);
 assert.doesNotMatch(report.html,/customer report approved|sent to customer/i);
 assert.equal(makePrintableDraft(item,{...figures,owner_checked:false}).ok,false);
});
test("private owner customer UI shows evidence levels and requires explicit checked figures",async()=>{
 const [html,script,source,style,api]=await Promise.all([
 "crm/customers/guide/index.html","crm/customers/customer-guide.mjs",
 "crm/customers/customer-draft-prep.mjs","crm/customers/customer-guide.css",
 "functions/api/crm/assessment-brief.ts"].map(read));
 for(const id of ["customer-draft-panel","customer-draft-form","customer-draft-status","customer-energy-indicators","customer-energy-indicator-bill","customer-energy-indicator-review","customer-energy-indicator-input"])assert.ok(html.includes('id="'+id+'"'),"Missing "+id);
 assert.ok(html.includes('name="owner_checked" type="checkbox" required'));
 assert.ok(html.includes('Nothing is saved or sent.'));
 assert.ok(script.includes('import {openOwnerDraft} from ' + '"../assessment-draft.mjs"'));
 assert.ok(script.includes('draftEligibilityFromBrief(brief)'));
 assert.ok(script.includes('brief.record?.enquiry_id!==selected.id'));
 assert.ok(script.includes('energyReviewRequestVersion++'));
 assert.ok(script.includes('currentEnergyBrief=null'));
 assert.ok(script.includes('window.open(...args)'));
 assert.ok(script.includes('request("/api/crm/assessment-brief?enquiry="+encodeURIComponent(enquiryId))'));
 assert.ok(!script.includes('method:"POST"'));
 assert.ok(source.includes('reviewed_source_count'));
 assert.ok(style.includes('@media(max-width:750px)'));
 assert.ok(api.includes('requireOwner(request, env)'));
});
