import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {energyReviewFromBrief} from "../../crm/customers/customer-energy-review.mjs";
const read=async path=>readFile(new URL("../../"+path,import.meta.url),"utf8");
const brief={
 schema:"ewm-assessment-evidence-brief/v1",
 record:{enquiry_id:"11111111-1111-4111-8111-111111111111"},
 source_documents:[{id:"mock-bill"}],
 bill_review:{reviewed_source_count:0},
 calculator_and_tariff_inputs:{available_in_this_record:true,snapshot:{inputs:{property_type:"business",postcode:"3064",bill_total:850,bill_days:91,kwh_period:3200,tariff_type:"demand",usage_timing:"daytime",existing_solar:"no",future_loads:"additional refrigeration",annual_savings:999999}}},
 evidence_quality:{unresolved_questions:["Review the original bill and confirm all tariffs.","Check operating hours and seasonal use."]}
};
test("owner energy review is read-only, never invents savings, and labels customer inputs as unverified",()=>{
 const r=energyReviewFromBrief(brief);
 assert.match(r.summary,/none is automatically bill-verified/);
 assert.match(r.evidence,/1 source document/);
 assert.match(r.caution,/No owner-checked/);
 assert.ok(r.inputs.some(f=>f.label==="Electricity bill amount"&&f.value.startsWith("$850")));
 assert.ok(r.inputs.some(f=>f.label==="Electricity used (kWh)"&&f.value==="3200 kWh"));
 assert.ok(r.inputs.some(f=>f.label==="Days covered by the bill"&&f.value==="91 days"));
 assert.ok(!r.inputs.some(f=>/saving|payback|price|recommended/i.test(f.label)));
 assert.ok(!JSON.stringify(r).includes("999999"));
 assert.equal(r.questions.length,2);
 assert.match(energyReviewFromBrief({...brief,bill_review:{reviewed_source_count:1}}).caution,/does not verify the whole bill/);
});
test("missing calculator or bill data never becomes an assumed solar recommendation",()=>{
 const r=energyReviewFromBrief({schema:brief.schema,source_documents:[],bill_review:{reviewed_source_count:0},calculator_and_tariff_inputs:{available_in_this_record:false},evidence_quality:{unresolved_questions:[]}});
 assert.match(r.summary,/No structured calculator answers/);
 assert.match(r.evidence,/0 source document/);
 assert.match(r.inputs[0].value,/No submitted calculator figures/);
 assert.match(r.questions[0],/original electricity bill/);
 assert.throws(()=>energyReviewFromBrief({}),/evidence could not be verified/);
});
test("owner customer page fetches only the exact selected case with no external AI or CRM write",async()=>{
 const [html,js,policy,briefAPI]=await Promise.all(["crm/customers/guide/index.html","crm/customers/customer-guide.mjs","crm/customers/customer-energy-review.mjs","functions/api/crm/assessment-brief.ts"].map(read));
 for(const key of ["customer-energy-load","customer-energy-status","customer-energy-evidence","customer-energy-inputs","customer-energy-questions","customer-energy-caution"])assert.ok(html.includes('id="'+key+'"'));
 assert.ok(js.includes('request("/api/crm/assessment-brief?enquiry="+encodeURIComponent(enquiryId))'));
 assert.ok(js.includes('brief.record?.enquiry_id!==enquiryId'));
 assert.ok(js.includes("requestVersion!==energyReviewRequestVersion"));
 assert.ok(js.includes("energyReviewRequestVersion++"));
 assert.ok(!js.includes('request("/api/crm/assessment-brief?enquiry="+encodeURIComponent(enquiryId)+"&handoff=chatgpt"'));
 assert.ok(!js.includes('fetch("/api/crm/assessment-report"'));
 assert.ok(briefAPI.includes('requireOwner(request, env)'));
 assert.ok(briefAPI.includes('if (chatGptHandoff) {'));
 assert.ok(policy.includes("No savings, system size, bill annualisation"));
});
