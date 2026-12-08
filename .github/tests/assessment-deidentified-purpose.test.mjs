import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {assessmentAiSharingDecision,buildAssessmentAiHandoff} from "../../functions/assessment-ai-handoff.js";
const id="10000000-0000-4000-8000-000000000001";
const hash="9".repeat(64);

test("not ticking the retired AI box does not block a normal de-identified assessment",()=>{
  assert.equal(assessmentAiSharingDecision(null).allowed,true);
  assert.equal(assessmentAiSharingDecision(JSON.stringify({allowed:false,scope:"assessment_draft_brief_for_chatgpt"})).allowed,true);
  assert.equal(assessmentAiSharingDecision(JSON.stringify({allowed:true})).allowed,true);
});
test("an explicitly recorded withdrawal/refusal remains binding until superseded",()=>{
  assert.equal(assessmentAiSharingDecision(JSON.stringify({allowed:false,evidence_source:"customer_withdrew"})).allowed,false);
  assert.equal(assessmentAiSharingDecision(JSON.stringify({allowed:true,evidence_source:"phone_conversation"})).allowed,true);
});
test("external ChatGPT handoff strips free-text details, file hashes, place names and identifiers",()=>{
  const h=buildAssessmentAiHandoff({
    customer:{name:"Jane Customer",email:"jane@example.com",phone:"0412 345 678"},
    objective:{interest:"Jane's bakery",customer_message:"My NMI 12345678912, 18 Private Road"},
    site:{type:"bakery",name:"Jane's Bakery",suburb_or_town:"Rareville",state_or_territory:"VIC"},
    calculator_and_tariff_inputs:{snapshot:{
      inputs:{property_type:"business",bill_total:2750,bill_days:92,kwh_period:9000,
        tariff_type:"flat",future_loads:"Jane Customer new home 18 Private Road",email:"jane@example.com"},
      estimate:{status:"estimate",annual_bill_aud:12000,
        scenarios:[{label:"Jane Customer private option",size_kw:19.8,annual_savings_range_aud:[3000,4200]}]}
    }},
    verified_bill_facts:[
      {field:"total_usage_kwh",value:"9000",source_sha256:hash},
      {field:"supply_charge",value:"$1.10/day",source_sha256:hash},
      {field:"retailer",value:"Jane's private retailer",source_sha256:hash}
    ],
    proposal_evidence_request:{
      received_evidence:[{filename:"jane@example.com bill.pdf",title:"18 Private Road"}],
      requested_evidence:[{why_needed:"Jane Customer address 18 Private Road"}]
    },
    assessment_readiness:{installer_only_checks:["18 Private Road roof"]}
  },id,"2026-10-30T00:00:00.000Z");
  const data=JSON.stringify(h);
  for(const secret of ["Jane Customer","jane@example.com","0412 345 678","18 Private Road",
    "Rareville","12345678912","Jane's private retailer",hash,"private option"])
    assert.equal(data.includes(secret),false,"Sensitive field leaked: "+secret);
  assert.equal(h.customer_request.statement,null);
  assert.equal(h.site_context.state_or_territory,"VIC");
  assert.equal(h.calculator_inputs.bill_total,2750);
  assert.equal(h.bill_evidence.verified_facts.length,2);
  assert.equal(h.bill_evidence.verified_facts[0].source_reference,"bill_1");
  assert.equal(h.privacy.deidentified_energy_data_only,true);
  assert.equal(h.privacy.owner_must_review_before_external_sharing,true);
});
test("CRM, PDF return and owner approval enforce explicit refusal but not extra checkbox",async()=>{
 const [brief,returnCode,approve,crm,form,calculator,privacy]=await Promise.all([
 "functions/api/crm/assessment-brief.ts","functions/api/crm/assessment-report.ts",
 "functions/api/crm/assessment-approve.ts","crm.js","calculator/index.html","calculator.js","privacy/index.html"
 ].map(path=>readFile(new URL("../../"+path,import.meta.url),"utf8")));
 assert.match(brief,/assessmentAiSharingDecision\(permission\?\.details_json\)/);
 assert.match(returnCode,/assessmentAiSharingDecision\(permission\?\.details_json\)/);
 assert.match(approve,/assessmentAiSharingDecision\(consent\?\.details_json\)/);
 assert.match(crm,/Preparing the de-identified assessment brief/);
 assert.match(crm,/Prepare a minimised energy-data brief\. Check it contains no identifying information/);
 assert.match(crm,/customer has expressly objected or a case safeguard prevents it/);
 assert.doesNotMatch(form,/name="assessment_ai_handoff_consent" type="checkbox"/);
 assert.doesNotMatch(calculator,/assessment_ai_handoff_consent: fields\.assessment_ai_handoff_consent/);
 assert.match(privacy,/You do not need to tick an extra AI checkbox/);
 assert.match(approve,/contact_consent/); // customer email permission remains separate
});
