import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {checkedBillSummary} from "../../crm/customers/customer-checked-bill.mjs";
const read=p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
const hash="a".repeat(64),other="b".repeat(64);
const doc={id:"source-file-one",filename:"Original electricity bill.pdf",sha256:hash};
const facts=[
 {field:"bill_period",value:"1 Oct 2025 - 30 Sep 2026",source_sha256:hash},
 {field:"billed_days",value:"365",source_sha256:hash},
 {field:"total_amount_due",value:"$5,250.70",source_sha256:hash},
 {field:"total_usage_kwh",value:"16785.25",source_sha256:hash},
 {field:"retailer",value:"Sample Retailer",source_sha256:hash}
];
const brief={source_documents:[doc],verified_bill_facts:facts};
test("one source-hash-linked 365-day bill offers only opt-in annual input values",()=>{
 const r=checkedBillSummary(brief);
 assert.equal(r.groups.length,1);
 assert.equal(r.groups[0].fields.find(x=>x.key==="total_amount_due").value,"$5,250.70");
 assert.deepEqual(r.candidate,{annual_bill_aud:"5250.7",annual_usage_kwh:"16785.25",days:365,source_hash:hash});
 assert.match(r.note,/Confirm/);
 assert.ok(!JSON.stringify(r).includes("solar_savings"));
});
test("never annualise partial periods or combine multiple bills and meters",()=>{
 const partial=checkedBillSummary({...brief,verified_bill_facts:facts.map(f=>f.field==="billed_days"?{...f,value:"91"}:f)});
 assert.equal(partial.candidate,null);
 const many=checkedBillSummary({...brief,source_documents:[doc,{id:"second-site",filename:"Second bill.pdf",sha256:other}]});
 assert.equal(many.candidate,null);
 const noAmount=checkedBillSummary({...brief,verified_bill_facts:facts.filter(f=>f.field!=="total_amount_due")});
 assert.equal(noAmount.candidate,null);
 const unresolved=checkedBillSummary({...brief,verified_bill_facts:facts.map(f=>({...f,source_sha256:other}))});
 assert.equal(unresolved.groups.length,0);
 assert.equal(unresolved.candidate,null);
 const withoutDays=checkedBillSummary({...brief,verified_bill_facts:facts.filter(f=>f.field!=="billed_days")});
 assert.equal(withoutDays.candidate,null);
 const invalidMoney=checkedBillSummary({...brief,verified_bill_facts:facts.map(f=>f.field==="total_amount_due"?{...f,value:"unverified adjustment"}:f)});
 assert.equal(invalidMoney.candidate,null);
});
test("no arbitrary values or customer identifiers enter source-bound visible evidence",()=>{
 const r=checkedBillSummary({...brief,verified_bill_facts:[
  ...facts,{field:"savings_low_aud",value:"$99,999",source_sha256:hash},
  {field:"account_number",value:"123456789",source_sha256:hash},
  {field:"total_usage_kwh",value:"888",source_sha256:other}
 ]});
 assert.equal(r.candidate.annual_usage_kwh,"16785.25");
 assert.ok(!r.groups[0].fields.some(f=>f.key==="account_number"||f.key==="savings_low_aud"));
});
test("owner-only CRM requires a separate explicit confirmation; no customer sends or backend writes",async()=>{
 const [html,js,api,policy]=await Promise.all(["crm/customers/guide/index.html","crm/customers/customer-guide.mjs","functions/api/crm/assessment-brief.ts","crm/customers/customer-draft-prep.mjs"].map(read));
 for(const id of ["customer-annual-transfer","customer-annual-confirm","customer-annual-use","customer-checked-bills-content","customer-checked-bills-note"])assert.ok(html.includes('id="'+id+'"'));
 assert.ok(js.includes('document.querySelector("#customer-annual-confirm").checked'));
 assert.ok(js.includes('brief.record?.enquiry_id===selected.id'));
 assert.ok(js.includes('current.source_hash!==candidate.source_hash'));
 assert.ok(js.includes('draftEligibilityFromBrief(brief).allowed'));
 assert.ok(js.includes('form.elements.namedItem("annual_bill_aud").value'));
 assert.ok(js.includes('form.elements.namedItem("annual_usage_kwh").value'));
 assert.ok(js.includes('currentEnergyBrief=null;currentAnnualCandidate=null'));
 assert.ok(js.includes('currentAnnualCandidate=null;'));
 assert.ok(!js.includes('method:"POST"'));
 assert.ok(api.includes('requireOwner(request, env)'));
 assert.ok(policy.includes('bill_storage_consent!==true'));
 assert.ok(policy.includes('service_response_consent!==true'));
});
