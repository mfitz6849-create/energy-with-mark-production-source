import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {customerGuide,customerListOrder} from "../../crm/customers/customer-guide-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const html=read("../../crm/customers/guide/index.html");
const ui=read("../../crm/customers/customer-guide.mjs");
const css=read("../../crm/customers/customer-guide.css");

test("one next-action card is ahead of advanced evidence and read-only customer controls",()=>{
 for(const id of ["customer-quick-action","customer-quick-text","customer-quick-why",
  "customer-quick-time","customer-quick-stage","customer-quick-contact","customer-quick-open","customer-more-details"]){
  assert.equal((html.match(new RegExp('id="'+id+'"',"g"))||[]).length,1,id);
 }
 assert.ok(html.indexOf('id="customer-quick-action"')<html.indexOf('id="customer-more-details"'));
 assert.ok(html.indexOf('id="customer-more-details"')<html.indexOf('id="customer-energy-review"'));
 assert.match(html,/<details id="customer-more-details"/);
 assert.ok(html.includes("customer-guide.mjs?v=20261106-guided-work3"));
 assert.match(css,/customer-quick-actions \.customer-button/);
 assert.match(css,/min-height:52px/);
});
test("owner receives a single record-linked next action, not a synthetic approval or message",()=>{
 assert.match(ui,/function showNextAction\(g\)/);
 assert.match(ui,/text\.textContent=g\.action\.what/);
 assert.match(ui,/why\.textContent=g\.action\.why/);
 assert.match(ui,/due\.textContent=g\.action\.when/);
 assert.ok(ui.includes("g.original_href"));
 assert.ok(ui.includes("g.saved_action&&g.opportunity_id"));
 assert.match(ui,/document\.querySelector\("#customer-more-details"\)\.open=false/);
 assert.match(ui,/showNextAction\(g\)/);
 assert.match(ui,/queueMicrotask/);
 assert.match(ui,/selected\?\.id===g.id/);
 assert.match(ui,/customer-energy-load/);
 assert.match(ui,/Assessment progress not confirmed/);
 assert.doesNotMatch(ui,/createScheduledPost|sendCustomerEmail|sendMessage\(/);
});
test("contact holds and identity gates remain prominent and unchanged",()=>{
 const base={id:"c001",name:"Example",stage:"lead",property_type:"business",status:"new",
   next_action:"Call customer",next_action_at:"2026-11-03T01:00:00Z"};
 const hold=customerGuide({...base,do_not_contact:1});
 assert.equal(hold.hold,true);
 assert.equal(hold.action.what,"Keep this customer on a contact hold");
 const identity=customerGuide({...base,identity_review_required:1});
 assert.equal(identity.identity,true);
 assert.equal(identity.action.what,"Check the customer's identity before proceeding");
 const closed=customerGuide({...base,stage:"closed"});
 assert.equal(closed.closed,true);
 assert.equal(closed.action.what,"Review the completed or closed customer history");
 const routine=customerGuide({...base});
 assert.equal(routine.action.what,"Call customer");
 assert.match(routine.original_href,/^\/crm\/\?focus_enquiry=c001#crm-enquiry-c001$/);
 assert.match(ui,/Do not contact this customer while the saved hold applies/);
 assert.match(ui,/Confirm identity and the right property/);
 assert.match(ui,/Closed customer record/);
});
test("all existing source and customer evidence controls remain present",()=>{
 for(const id of ["customer-energy-load","customer-checked-bills-content","customer-annual-confirm",
  "customer-draft-form","customer-formal-status","customer-formal-open","customer-activity",
  "customer-original","customer-communications","customer-proposal"]){
  assert.match(html,new RegExp('id="'+id+'"'));
 }
 assert.match(ui,/draftEligibilityFromBrief/);
 assert.match(ui,/checkedBillSummary/);
 assert.match(ui,/formalReportSummary/);
 assert.match(ui,/source_sha256|source_hash/);
 assert.match(ui,/assessment-brief\?enquiry=/);
 assert.match(ui,/Never use handoff=chatgpt here/);
});
