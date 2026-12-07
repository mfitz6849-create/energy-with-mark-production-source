import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { assessOwnerInputs, isEligibleForDraft, makePrintableDraft } from "../../crm/assessment-draft.mjs";

const enquiry={
  id:"customer-uuid",reference:"EWM-SYNTHETIC-ONLY",name:"Fictional Customer",
  status:"new",stage:"assessment_preparing",
  property_name:"Test Property",property_state:"VIC",
  bill_documents:[{id:"synthetic-file"}],
};
const inputs={
  evidence:"bill_reviewed",annual_bill_aud:"3000",annual_usage_kwh:"7500",
  solar_kw:"6.6",battery_kwh:"0",savings_low_aud:"1500",savings_high_aud:"2000",
  cost_low_aud:"10000",cost_high_aud:"14000",
  evidence_note:"Owner reviewed fictional test bill and entered annual cost.",
  assumptions:"Rates and usage held constant; roof suitability not checked.",
  recommendation:"Investigate solar only, pending a professional site and installer check.",
  owner_checked:true,
};

test("computes conservative bounded ranges without pretending to forecast tariffs",()=>{
  const result=assessOwnerInputs(inputs);
  assert.equal(result.ok,true);
  assert.equal(result.figures.annualRemainingLow,1000);
  assert.equal(result.figures.annualRemainingHigh,1500);
  assert.equal(result.figures.paybackLow,5);
  assert.equal(result.figures.paybackHigh,14000/1500);
  assert.equal(result.figures.tenYearBenefitLow,1000);
  assert.equal(result.figures.tenYearBenefitHigh,10000);
  assert.equal(result.figures.noChangeTenYear,30000);
});

test("rejects missing owner confirmation, unsupported annual costs and inconsistent ranges",()=>{
  for(const update of [
    {owner_checked:false},{annual_bill_aud:""},
    {annual_bill_aud:"3000",savings_high_aud:"4000"},
    {cost_low_aud:"16000",cost_high_aud:"10000"},
    {savings_low_aud:"2000",savings_high_aud:"1500"},
    {solar_kw:"-1"},{annual_bill_aud:"Infinity"},
    {evidence_note:"unknown"},{assumptions:"none"},{recommendation:"buy"},
  ]) assert.equal(assessOwnerInputs({...inputs,...update}).ok,false);
});

test("closed, declined and completed customer cases cannot create new drafts",()=>{
  for(const state of ["closed","closed_not_proceeding","declined","complete"]){
    assert.equal(isEligibleForDraft({...enquiry,status:state}),false);
    assert.equal(isEligibleForDraft({...enquiry,stage:state}),false);
    assert.equal(makePrintableDraft({...enquiry,status:state},inputs).ok,false);
  }
});

test("three-page print draft is explicitly non-approved and includes material limitations",()=>{
  const result=makePrintableDraft(enquiry,inputs);
  assert.equal(result.ok,true);
  assert.equal((result.html.match(/class="sheet"/g)||[]).length,3);
  assert.match(result.html,/Print \/ Save as PDF/);
  assert.match(result.html,/INTERNAL DRAFT/);
  assert.match(result.html,/not a promise/i);
  assert.match(result.html,/Government incentives and rebates/);
  assert.match(result.html,/No finance cost, maintenance, replacement or tariff changes/);
  assert.match(result.html,/0434 151 237/);
  assert.match(result.html,/Owner-reviewed bill available in CRM/);
});

test("missing bill does not masquerade as independently verified",()=>{
  const result=makePrintableDraft({...enquiry,bill_documents:[]},inputs);
  assert.equal(result.ok,true);
  assert.match(result.html,/no file is currently attached/i);
});

test("untrusted CRM and owner-entered fields are HTML escaped",()=>{
  const result=makePrintableDraft({...enquiry,name:'<img src=x onerror="alert(1)">',
    property_name:'<script>alert(1)</script>'},{...inputs,recommendation:'A solar option; <svg onload=alert(1)> review professionally.'});
  assert.equal(result.ok,true);
  assert.doesNotMatch(result.html,/<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(result.html,/<svg onload/);
  assert.doesNotMatch(result.html,/<img src=x onerror/);
  assert.match(result.html,/&lt;script&gt;/);
});

test("draft route has no customer sending, remote calculation, or hidden persistence",async()=>{
  const module=await readFile(new URL("../../crm/assessment-draft.mjs",import.meta.url),"utf8");
  const ui=await readFile(new URL("../../crm.js",import.meta.url),"utf8");
  assert.doesNotMatch(module,/\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon/);
  assert.match(ui,/appendOwnerAssessmentDraft\(card, item\)/);
  assert.match(ui,/new FormData\(form\)/);
  assert.match(ui,/import\("\/crm\/assessment-draft\.mjs"\)/);
  assert.match(ui,/window\.open\("","_blank"\)/);
});
