import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {buildAssessmentChatGptPrompt,buildAssessmentCoverEmail} from "../../crm/assessment-chatgpt-bridge.mjs";

const handoff={
  schema:"ewm-chatgpt-assessment-draft-handoff/v1",
  handoff_id:"12345678-1234-4123-8123-123456789012",
  integrity:{algorithm:"SHA-256",sha256:"b".repeat(64)},
  bill_evidence:{status:"no_current_owner_reviewed_bill_fields",verified_facts:[]},
  customer_request:{statement:"Customer would like to know if solar is suitable."}
};

test("de-identified assessment package has exact owner-controlled PDF and JSON return instructions",()=>{
  const text=buildAssessmentChatGptPrompt(handoff);
  assert.match(text,/BEGIN_EWM_ASSESSMENT_EVIDENCE_JSON/);
  assert.match(text,/END_EWM_ASSESSMENT_EVIDENCE_JSON/);
  assert.match(text,/one downloadable ZIP package/);
  assert.match(text,/EWM_Assessment_Return\.zip/);
  assert.match(text,/provide the PDF and JSON separately/);
  assert.match(text,/three-to-five-page assessment DRAFT PDF/);
  assert.match(text,/under 700 KB/);
  assert.match(text,/owner must personalise and check the PDF locally before approval/);
  assert.match(text,/Do not invent bill readings/);
  assert.match(text,/ewm-chatgpt-assessment-manifest\/v1/);
  assert.match(text,/BEGIN_EWM_RETURN_MANIFEST_JSON_EXAMPLE/);
  assert.match(text,/END_EWM_RETURN_MANIFEST_JSON_EXAMPLE/);
  assert.match(text,/\[REPLACE:/);
  assert.match(text,/12345678-1234-4123-8123-123456789012/);
  assert.match(text,/b{64}/);
  assert.match(text,/no_current_owner_reviewed_bill_fields/);
});

test("missing schema, handoff ID, digest or oversize package cannot be copied as valid",()=>{
  for (const item of [
    null,
    {...handoff,schema:"wrong"},
    {...handoff,handoff_id:"wrong"},
    {...handoff,integrity:{sha256:"short"}},
    {...handoff,customer_request:{statement:"X".repeat(85000)}},
  ]) assert.throws(()=>buildAssessmentChatGptPrompt(item));
});

test("prepared owner cover email is warm, qualified and makes no guarantee",()=>{
  const cover=buildAssessmentCoverEmail("Morgan Example");
  assert.match(cover,/^Hi Morgan,/);
  assert.match(cover,/I've attached your free energy assessment/);
  assert.match(cover,/estimates, not guarantees/);
  assert.match(cover,/no obligation to proceed/);
  assert.match(cover,/0434 151 237/);
  assert.doesNotMatch(cover,/your annual savings will be|guaranteed rebate/);
  assert.match(buildAssessmentCoverEmail("Joe\nBcc: attacker@example.com"),/^Hello,/);
  assert.match(buildAssessmentCoverEmail(""),/^Hello,/);
});

test("CRM only prepares de-identified handoff on an explicit owner click and does not send automatically",async()=>{
  const crm=await readFile(new URL("../../crm.js",import.meta.url),"utf8");
  const bridge=await readFile(new URL("../../crm/assessment-chatgpt-bridge.mjs",import.meta.url),"utf8");
  assert.match(crm,/if \(aiHandoff.allowed === true\)/);
  assert.match(crm,/prepareAI.addEventListener\("click"/);
  assert.match(crm,/fetch\(handoffLink.href,\{credentials:"same-origin"/);
  assert.match(crm,/buildAssessmentChatGptPrompt\(handoff\)/);
  assert.match(crm,/copyAI.addEventListener\("click"/);
  assert.match(crm,/navigator.clipboard.writeText\(aiContent.value\)/);
  assert.match(crm,/openAI.href="https:\/\/chatgpt.com\/"/);
  assert.match(crm,/buildAssessmentCoverEmail\(item.name\)/);
  assert.match(crm,/Open report in owner review/);
  assert.match(crm,/checkAssessmentReturnManifest\(returned,latestPreparedHandoff\)/);
  assert.match(crm,/const response=await fetch\("\/api\/crm\/assessment-approve"/);
  assert.doesNotMatch(bridge,/\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon/);
});
