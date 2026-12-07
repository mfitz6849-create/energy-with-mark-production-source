import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import { validateAssessmentPermissionInput, canRecordAssessmentPermission } from "../../functions/assessment-permission-policy.mjs";
import { hasAssessmentAiHandoffConsent } from "../../functions/assessment-ai-handoff.js";

const valid={allowed:true,confirmed:true,source:"phone_conversation",
  evidence_note:"Customer explicitly consented during the energy assessment phone call."};

test("consent is explicitly attested, scoped and never inferred from bill, appointment or marketing",()=>{
  const result=validateAssessmentPermissionInput(valid);
  assert.equal(result.ok,true);
  assert.equal(result.source,"phone_conversation");
  for(const value of [
    {...valid,confirmed:false},{...valid,allowed:"yes"},
    {...valid,source:"bill_uploaded"},{...valid,source:"customer_withdrew"},
    {...valid,evidence_note:"customer agreed"},
    {...valid,evidence_note:"Account 123456789123"},
    {...valid,evidence_note:"<injection>special</injection>"},
  ])assert.equal(validateAssessmentPermissionInput(value).ok,false);
  const stored=JSON.stringify({allowed:true,scope:"assessment_draft_brief_for_chatgpt",
    consent_text_version:"assessment-chatgpt-handoff-v1",recorded_at:"2026-10-29T14:00:00.000Z",
    evidence_source:"phone_conversation",evidence_note:result.evidence_note});
  assert.equal(hasAssessmentAiHandoffConsent(stored),true);
  assert.equal(hasAssessmentAiHandoffConsent(JSON.stringify({...JSON.parse(stored),allowed:false})),false);
});

test("withdrawal remains possible for a closed case, new consent requires active verified case",()=>{
  for(const interest of ["Energet confirmed appointment","Business solar assessment","Rural property","Sport/community club","Free personal energy assessment"]){
    assert.equal(canRecordAssessmentPermission({
      status:"new",stage:"assessment_preparing",identity_review_required:0,do_not_contact:0,interest
    },true),true);
  }
  for(const item of [
    {status:"closed",stage:"assessment_preparing",do_not_contact:0},
    {status:"new",stage:"declined",do_not_contact:0},
    {status:"new",stage:"assessment_preparing",identity_review_required:1,do_not_contact:0},
    {status:"new",stage:"assessment_preparing",identity_review_required:0,do_not_contact:1},
  ]) {
    assert.equal(canRecordAssessmentPermission(item,true),false);
    assert.equal(canRecordAssessmentPermission(item,false),true);
  }
  assert.equal(validateAssessmentPermissionInput({allowed:false,confirmed:true,
    source:"customer_withdrew",evidence_note:"The customer directly asked for no ChatGPT processing."}).ok,true);
  assert.equal(validateAssessmentPermissionInput({...valid,allowed:false}).ok,false);
});

test("owner-only recording endpoint captures permission audit and does not contact customer",async()=>{
  const s=await readFile(new URL("../../functions/api/crm/assessment-permission.ts",import.meta.url),"utf8");
  assert.match(s,/requireOwner\(request,env\)/);
  assert.match(s,/request.headers.get\("origin"\)!==url.origin/);
  assert.match(s,/validateAssessmentPermissionInput\(input\)/);
  assert.match(s,/canRecordAssessmentPermission\(row,decision.allowed\)/);
  assert.match(s,/customer_assessment_chatgpt_handoff_permission/);
  assert.match(s,/ASSESSMENT_AI_CONSENT_VERSION/);
  assert.match(s,/customer_contacted:false/);
  assert.doesNotMatch(s,/sendEmail|Lark|mailbox\\.send/);
});

test("every active property type gets assessment permission tools, not just one form interest",async()=>{
  const ui=await readFile(new URL("../../crm.js",import.meta.url),"utf8");
  assert.match(ui,/appendAssessmentPermissionControl\(card, item\)/);
  assert.match(ui,/if \(assessmentCaseOpen\)/);
  assert.match(ui,/source:source.value,evidence_note:note.value.trim\(\),confirmed:attest.checked/);
  assert.match(ui,/Direct conversation by telephone/);
  assert.match(ui,/Customer declined or withdrew/);
  assert.match(ui,/Customer explicitly agrees after a previous refusal/);
  assert.doesNotMatch(ui,/if \(item\.interest === "Free personal energy assessment"\)/);
});

test("revoking consent invalidates prepared handoffs, saved report approvals and the send-time Worker",async()=>{
  const paths=["functions/api/crm/assessment-report.ts","functions/assessment-approval-gates.mjs",
    "workers/energy-with-mark-follow-up/src/index.js"];
  for(const p of paths){
    const s=await readFile(new URL("../../"+p,import.meta.url),"utf8");
    assert.match(s,/customer_assessment_chatgpt_handoff_permission/);
    assert.match(s,/owner_bill_source_facts_reviewed/);
  }
});
