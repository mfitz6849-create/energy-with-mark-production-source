import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {customerGuide,customerListOrder,melbourneDue} from "../../crm/customers/customer-guide-policy.mjs";

const base={
 id:"11111111-1111-4111-8111-111111111111",reference:"EWM-123",name:"Example Bakery",interest:"Solar and batteries",
 status:"new",stage:"contacting",next_action:"Call to review electricity bill",
 next_action_at:"2026-10-30 02:00:00",
 contact_preference:"phone",do_not_contact:0,identity_review_required:0,
 property_type:"business",property_name:"Example Bakery",property_suburb:"Melbourne",
 bill_documents:[{id:"bill-1"}],activity:[],properties:[]
};
test("customer guide returns owner-friendly who what where when why how, not invented sends",()=>{
 const row=customerGuide(base,null,false,new Date("2026-10-30T03:00:00Z"));
 assert.equal(row.overdue,true);
 assert.match(row.action.when,/Melbourne time/);
 for(const key of ["who","what","where","when","why","finished_when"])
  assert.ok(row.action[key].length>10,key);
 assert.ok(row.action.how.length>=3);
 assert.ok(row.action.questions.some(q=>q.includes("trading")||q.includes("production")));
 assert.equal(row.assessment_sent_confirmed,false);
 assert.match(row.progress,/not independently checked/);
});
test("do-not-contact and identity holds cannot be described as outreach tasks",()=>{
 const held=customerGuide({...base,do_not_contact:1},null,false);
 assert.equal(held.issue,"hold_contact");
 assert.match(held.action.title||held.action.what,/hold/i);
 assert.match(held.action.how.join(" "),/Do not|restriction|without/i);
 assert.equal(held.hold,true);
 const identity=customerGuide({...base,do_not_contact:0,identity_review_required:1},null,false);
 assert.equal(identity.issue,"identity");
 assert.match(identity.action.why,/identity review/i);
});
test("closed customers cannot be treated as open leads",()=>{
 const record=customerGuide({...base,status:"closed",next_action:""},null,false);
 assert.equal(record.closed,true);
 assert.match(record.action.when,/No new customer work/);
 assert.equal(customerListOrder([record,customerGuide(base)])[1].closed,true);
});
test("assessment stages use only actual returned evidence and do not infer delivery",()=>{
 const caseRow={key:"owner_review",label:"PDF returned",next:"Review exact PDF",verifiedSend:false};
 const review=customerGuide({...base,next_action:"",next_action_at:null},caseRow,true);
 assert.equal(review.issue,"assessment");
 assert.equal(review.assessment_sent_confirmed,false);
 assert.match(review.progress,/awaiting your review/i);
 const sent=customerGuide(base,{key:"sent_confirmed",verifiedSend:true},true);
 assert.equal(sent.assessment_sent_confirmed,true);
 const unknown=customerGuide(base,null,true);
 assert.equal(unknown.progress_verified,false);
});
test("UTC SQLite deadlines are treated as UTC and no invented deadline exists",()=>{
 assert.equal(melbourneDue("2026-10-30 02:00:00"),Date.parse("2026-10-30T02:00:00Z"));
 assert.equal(melbourneDue(null),null);
 assert.equal(melbourneDue("not a date"),null);
 assert.match(customerGuide({...base,next_action_at:null}).action.when,/No agreed deadline/);
});
test("only owner-authenticated read sources, no new customer writes in guide",()=>{
 const page=readFileSync(new URL("../../crm/customers/guide/index.html",import.meta.url),"utf8");
 const script=readFileSync(new URL("../../crm/customers/customer-guide.mjs",import.meta.url),"utf8");
 const root=readFileSync(new URL("../../crm/index.html",import.meta.url),"utf8");
 assert.match(page,/Who|what|exact next steps/i);
 assert.match(page,/id="customer-detail"/);
 assert.match(page,/id="customer-copy"/);
 assert.match(script,/\/api\/crm\/enquiries/);
 assert.match(script,/\/api\/crm\/assessment-activation/);
 assert.match(script,/credentials:"same-origin"/);
 assert.doesNotMatch(script,/method\s*:\s*["'](?:POST|PATCH|DELETE|PUT)["']/);
 assert.match(root,/href="\/crm\/customers\/"/);
});
