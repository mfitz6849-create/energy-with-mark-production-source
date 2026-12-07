import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import { normalizeOwnerBillReview, selectCurrentOwnerBillFacts } from "../../functions/owner-bill-review.mjs";
import { buildAssessmentAiHandoff } from "../../functions/assessment-ai-handoff.js";

const hash="b".repeat(64);
const source={id:"00000000-0000-4000-8000-000000000001",sha256:hash};
const reviewed={confirmed:true,review_note:"Compared usage and supply rates with the actual original PDF page two",
  facts:{total_usage_kwh:"1000",supply_charge:"$1.10/day",retailer:"Example Energy",total_amount_due:"$300.00"}};
const event={event_type:"owner_bill_source_facts_reviewed",occurred_at:"2026-10-29T12:00:00.000Z",
  details_json:JSON.stringify({source_document_id:source.id,source_sha256:hash,
    review_note:reviewed.review_note,facts:normalizeOwnerBillReview(reviewed).facts})};

test("valid partial review retains exact bill units but no unknown or invented fields",()=>{
  const value=normalizeOwnerBillReview(reviewed);
  assert.equal(value.ok,true);assert.equal(value.facts.length,4);
  assert.equal(value.facts.find(x=>x.field==="supply_charge").value,"$1.10/day");
});
test("owner must explicitly confirm, with a source review note, and valid fields",()=>{
  for(const inputs of [
    {...reviewed,confirmed:false},{...reviewed,review_note:"looks ok"},
    {...reviewed,facts:{}},{...reviewed,facts:{nmi:"123456789"}},
    {...reviewed,facts:{retailer:"Test <script>"}},
    {...reviewed,facts:{total_usage_kwh:"1000 kWh"}},
    {...reviewed,facts:{total_amount_due:"300"}},
    {...reviewed,facts:{supply_charge:"1.10"}},
    {...reviewed,facts:{retailer:"Account 123456789123"}},
  ])assert.equal(normalizeOwnerBillReview(inputs).ok,false);
});
test("only latest source-bound reviews survive, not removed or replaced bills",()=>{
  const found=selectCurrentOwnerBillFacts([event],[source]);
  assert.equal(found.status,"owner_reviewed_bill_fields");
  assert.equal(found.facts.length,4);
  assert.equal(found.reviewed_source_count,1);
  assert.deepEqual(selectCurrentOwnerBillFacts([event],[]).facts,[]);
  assert.deepEqual(selectCurrentOwnerBillFacts([event],[{...source,sha256:"c".repeat(64)}]).facts,[]);
});
test("a newer review supersedes an older review of the same bill",()=>{
  const newer={...event,occurred_at:"2026-10-29T13:00:00.000Z",
    details_json:JSON.stringify({source_document_id:source.id,source_sha256:hash,
      review_note:reviewed.review_note,facts:[{field:"total_usage_kwh",value:"1200"}]})};
  const result=selectCurrentOwnerBillFacts([event,newer],[source]);
  assert.equal(result.facts.length,1);
  assert.equal(result.facts[0].value,"1200");
});
test("de-identified handoff includes reviewed numerical energy facts but no raw bill hash or identity",()=>{
  const verified=selectCurrentOwnerBillFacts([event],[source]);
  const brief={customer:{name:"Fictional Customer",email:"fake@example.test",phone:"0412345678"},
    record:{reference:"EWM-PRIVATE-REFERENCE"},bill_review:{status:verified.status},
    verified_bill_facts:verified.facts,site:{type:"home",suburb_or_town:"Melbourne",state_or_territory:"VIC"}};
  const h=buildAssessmentAiHandoff(brief,"00000000-0000-4000-8000-000000000002","2026-10-29T14:00:00.000Z");
  assert.equal(h.bill_evidence.verified_facts.length,3);
  assert.equal(h.bill_evidence.verified_facts[0].source_reference,"bill_1");
  assert.equal(JSON.stringify(h).includes(hash),false);
  const text=JSON.stringify(h);
  assert.doesNotMatch(text,/fake@example\.test|0412345678|EWM-PRIVATE-REFERENCE/);
});
test("new bill review after handoff makes old report return stale",async()=>{
  const report=await readFile(new URL("../../functions/api/crm/assessment-report.ts",import.meta.url),"utf8");
  const brief=await readFile(new URL("../../functions/api/crm/assessment-brief.ts",import.meta.url),"utf8");
  const endpoint=await readFile(new URL("../../functions/api/crm/bill-review-verify.ts",import.meta.url),"utf8");
  assert.match(report,/owner_bill_source_facts_reviewed/);
  assert.match(brief,/selectCurrentOwnerBillFacts\(billReviews\.results/);
  assert.match(endpoint,/requireOwner\(request,env\)/);
  assert.match(endpoint,/assessmentCaseIsActive\(source\.status,source\.stage\)/);
  assert.match(endpoint,/source\.sha256/);
  assert.match(endpoint,/owner_bill_source_facts_reviewed/);
  assert.doesNotMatch(endpoint,/(?:lark\.send|sendEmail|queueDelivery)\s*\(/);
});
