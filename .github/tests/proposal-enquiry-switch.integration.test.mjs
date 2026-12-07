import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const ui = await readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8");
const start = ui.indexOf('evidenceForm.addEventListener("submit", async event => {');
const end = ui.indexOf("async function submitLifecycle(",start);
assert.ok(start>=0 && end>start, "Real CRM save handlers must be extractable");
const source=ui.slice(start,end);

function makeForm(values={}){
  const listeners=new Map();
  return {
    values, listeners, resets:0,
    elements:{namedItem(name){return name==="reminder_agreed"?{checked: Boolean(values.reminder_agreed)}:{value:values[name]??""};}},
    querySelector(){return {hidden:false};},
    addEventListener(type,cb){listeners.set(type,cb);},
    reset(){this.resets++;},
  };
}

function harness(){
  const evidenceForm=makeForm({evidence_key:"bill_pages",status:"verified",source_reference:"fictional-bill-one",owner_note:"Owner reviewed all bill pages"});
  const directionForm=makeForm({direction:"formal_proposal",channel:"call",call_source:"fictional-call-2026-10-29",customer_words:"Please prepare a formal proposal",owner_note:"Customer requested a nonbinding quote"});
  const calls=[],messages=[],errors=[],busy=[];
  const queue=[];
  const context={
    evidenceForm,directionForm,FormData:class {constructor(form){this.form=form;}*[Symbol.iterator](){yield* Object.entries(this.form.values);}},
    setBusy(value){busy.push(value);},
    requestJson(url,options){calls.push({url,body:JSON.parse(options.body)});return new Promise((resolve,reject)=>queue.push({resolve,reject}));},
    setMessage(value){messages.push(value);},
    showRequestError(...args){errors.push(args);},
    ownerAccessMessage(error){return error instanceof Error?error.message:String(error);},
    statusNode:{},
    async refreshState(){calls.push({url:"refresh"});},
  };
  vm.runInNewContext(`let selectedEnquiry="customer-one"; let readinessRequestSequence=1;
    ${source}
    globalThis.switchEnquiry = (id) => { selectedEnquiry=id; readinessRequestSequence++; };
    `,context,{timeout:2000});
  return {context,evidenceForm,directionForm,calls,messages,errors,busy,queue,
    submitEvidence:()=>evidenceForm.listeners.get("submit")({preventDefault(){}}),
    submitDirection:()=>directionForm.listeners.get("submit")({preventDefault(){}}),
    switchEnquiry:context.switchEnquiry};
}

for(const kind of ["Evidence","Direction"]){
  test(`Section 4 ${kind} save belongs to originally selected enquiry, even after switching customers`,async()=>{
    const h=harness();
    const promise=kind==="Evidence"?h.submitEvidence():h.submitDirection();
    assert.equal(h.calls.length,1);
    assert.equal(h.calls[0].body.enquiry_id,"customer-one");
    h.switchEnquiry("customer-two");
    h.queue[0].resolve({ok:true});
    await promise;
    assert.equal(h.evidenceForm.resets,0);
    assert.equal(h.directionForm.resets,0);
    assert.equal(h.calls.filter(x=>x.url==="refresh").length,0);
    assert.equal(h.messages.length,0);
    assert.equal(h.errors.length,0);
  });
  test(`Section 4 ${kind} save cannot paint an obsolete error over a different customer`,async()=>{
    const h=harness();
    const promise=kind==="Evidence"?h.submitEvidence():h.submitDirection();
    h.switchEnquiry("customer-two");
    h.queue[0].reject(new Error("Synthetic request error for customer one"));
    await promise;
    assert.equal(h.errors.length,0);
    assert.equal(h.messages.length,0);
    assert.equal(h.evidenceForm.resets+h.directionForm.resets,0);
    assert.equal(h.calls.filter(x=>x.url==="refresh").length,0);
  });
  test(`Section 4 ${kind} save still updates exact currently selected case normally`,async()=>{
    const h=harness();
    const promise=kind==="Evidence"?h.submitEvidence():h.submitDirection();
    h.queue[0].resolve({ok:true});
    await promise;
    assert.equal(h.calls[0].body.enquiry_id,"customer-one");
    assert.equal(h.calls.filter(x=>x.url==="refresh").length,1);
    assert.equal(h.messages.length,1);
    assert.equal(kind==="Evidence"?h.evidenceForm.resets:h.directionForm.resets,1);
  });
}

test("switching enquiries clears confidential evidence, customer words and mail-source form fields",()=>{
  const select=ui.indexOf('enquirySelect.addEventListener("change", async () => {');
  const next=ui.indexOf('checkButton.addEventListener("click"',select);
  assert.ok(select>=0 && next>select);
  const handler=ui.slice(select,next);
  const resetOrder=[handler.indexOf("++readinessRequestSequence;"),handler.indexOf("evidenceForm.reset();"),handler.indexOf("directionForm.reset();"),handler.indexOf("proposalHashInput.value")];
  assert.ok(resetOrder.every((value,i)=>value>=0 && (!i || value>resetOrder[i-1])), "Each form clears before loading a new enquiry");
  assert.match(handler,/directionForm\.elements\.namedItem\("channel"\)\.value = "call"/);
  assert.match(handler,/manualSnapshotFingerprint = null/);
});

const lifecycleStart=ui.indexOf("async function submitLifecycle(");
const lifecycleEnd=ui.indexOf('draftForm.addEventListener("submit"',lifecycleStart);
assert.ok(lifecycleStart>=0 && lifecycleEnd>lifecycleStart,"Real lifecycle submit helper must be extractable");
const lifecycleSource=ui.slice(lifecycleStart,lifecycleEnd);
function lifecycleHarness(){
  const form=makeForm();
  const messages=[],errors=[],queue=[],calls=[];
  const context={
    setBusy(){},
    lifecycleStatus:{},
    setMessage(x){messages.push(x)},
    showRequestError(...args){errors.push(args)},
    ownerAccessMessage(error){return String(error)},
    async refreshState(){calls.push({refresh:true})},
    requestJson(url,opts){calls.push({url,body:JSON.parse(opts.body)});return new Promise((resolve,reject)=>queue.push({resolve,reject}));},
  };
  const scope={...context,providedForm:form};
  vm.runInNewContext(`let selectedEnquiry="customer-one";let readinessRequestSequence=1;
    ${lifecycleSource}
    globalThis.submit=payload=>submitLifecycle(globalThis.providedForm,payload,"Saved without contacting anyone");
    globalThis.switchAwayAndBack=()=>{selectedEnquiry="customer-two";readinessRequestSequence++;selectedEnquiry="customer-one";readinessRequestSequence++;};
    `,scope,{timeout:2000});
  return {scope,form,messages,errors,queue,calls};
}
test("an A-to-B-to-A selection sequence invalidates an older owner lifecycle success",async()=>{
  const h=lifecycleHarness(),pending=h.scope.submit({action:"draft_saved"});
  assert.equal(h.calls[0].body.enquiry_id,"customer-one");
  h.scope.switchAwayAndBack();
  h.queue[0].resolve({ok:true});
  await pending;
  assert.equal(h.form.resets,0);
  assert.equal(h.messages.length,0);
  assert.equal(h.calls.filter(x=>x.refresh).length,0);
});
test("an A-to-B-to-A selection sequence discards obsolete lifecycle errors",async()=>{
  const h=lifecycleHarness(),pending=h.scope.submit({action:"draft_saved"});
  h.scope.switchAwayAndBack();
  h.queue[0].reject(new Error("Old fictional failure"));
  await pending;
  assert.equal(h.errors.length,0);
  assert.equal(h.form.resets,0);
});
test("current owner lifecycle success still refreshes its correct case",async()=>{
  const h=lifecycleHarness(),pending=h.scope.submit({action:"draft_saved"});
  h.queue[0].resolve({ok:true});
  await pending;
  assert.equal(h.form.resets,1);
  assert.equal(h.messages.length,1);
  assert.equal(h.calls.filter(x=>x.refresh).length,1);
});
