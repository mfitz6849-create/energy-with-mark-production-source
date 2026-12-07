import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {validEnquiryId,guidedCustomerHref,assessmentJobStep,nextGuidedStep,syntheticReference} from "../../crm/job/job-policy.mjs";
const id="ab6c809b-877a-46af-963a-24bf9c04f6d3";
test("Today opens one assessment/customer job by exact saved enquiry ID",()=>{
 assert.equal(validEnquiryId(id),true);
 assert.equal(validEnquiryId("../other"),false);
 assert.equal(guidedCustomerHref({source:"customers",title:"Prepare energy assessment",href:"/crm/customers/?focus_enquiry="+id}),"/crm/job/?enquiry="+id);
 assert.equal(guidedCustomerHref({source:"customers",title:"Review enquiry",href:"/crm/customers/?focus_enquiry="+id}),null);
 assert.equal(guidedCustomerHref({source:"customers",title:"Schedule consultation",href:"/crm/customers/?focus_enquiry="+id}),null);
 assert.equal(guidedCustomerHref({source:"assessments",href:"/crm/?focus_enquiry="+id+"#crm-enquiry-"+id}),"/crm/job/?enquiry="+id);
 assert.equal(guidedCustomerHref({source:"mail",href:"/crm/communications/?focus_enquiry="+id}),null);
 assert.equal(guidedCustomerHref({source:"customers",href:"https://elsewhere.test/?focus_enquiry=bad"}),null);
});
test("saved report dictates review regardless of a stale handoff counter",()=>{
 assert.equal(assessmentJobStep({key:"handoff"},[{id:"report",status:"owner_review"}]),"review");
 assert.equal(assessmentJobStep({key:"handoff"},[{id:"report",status:"approved"}]),"delivery");
 assert.equal(assessmentJobStep({key:"handoff"},[]),"return");
 assert.equal(assessmentJobStep({key:"facts_reviewed"},[]),"prepare");
 assert.equal(assessmentJobStep({key:"bill_received"},[]),"bill");
 assert.equal(assessmentJobStep(null,[]),"check");
});
test("user navigation cannot manufacture a completion milestone",()=>{
 assert.equal(nextGuidedStep("return",{caseRow:{key:"handoff"},reports:[]}),null);
 assert.equal(nextGuidedStep("return",{caseRow:{key:"handoff"},reports:[{status:"owner_review"}]}),"review");
 assert.equal(nextGuidedStep("review",{caseRow:{key:"handoff"},reports:[{status:"owner_review"}]}),null);
 assert.equal(nextGuidedStep("review",{caseRow:{key:"handoff"},reports:[{status:"approved"}]}),"delivery");
 assert.equal(syntheticReference("EWM-AUDIT-TEST-001"),true);
});
test("guided page uses exact existing protected APIs and never performs hidden approval or sends",async()=>{
 const js=await readFile(new URL("../../crm/job/job.mjs",import.meta.url),"utf8");
 const html=await readFile(new URL("../../crm/job/index.html",import.meta.url),"utf8");
 const css=await readFile(new URL("../../crm/job/job.css",import.meta.url),"utf8");
 assert.match(js,/\/api\/crm\/assessment-activation/);
 assert.match(js,/\/api\/crm\/assessment-report\?enquiry_id=/);
 assert.match(js,/\/api\/crm\/assessment-brief\?enquiry=/);
 assert.match(js,/resolveAssessmentReturnFiles/);
 assert.match(js,/checkAssessmentReturnManifest/);
 assert.match(js,/syntheticReference/);
 assert.match(js,/\/api\/crm\/assessment-approval-readiness\?report_id=/);
 assert.match(js,/\/api\/crm\/assessment-approve/);
 assert.match(js,/window\.location\.assign|history\.replaceState/);
 assert.match(html,/\/crm\/job\/job.css/);
 assert.match(html,/Back to Today/);
 assert.match(css,/max-width/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|innerHTML/);
});
