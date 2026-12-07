import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {consultationCustomerGate,consultationOwnerDecision,consultationNextAction} from "../../functions/consultation-owner-policy.mjs";

const base={id:"11111111-2222-4333-8444-555555555555",reference:"EWM-REAL-CASE",
 email:"person@business.example",contact_consent:1,identity_review_required:0,
 status:"new",stage:"enquiry_received",do_not_contact:0};
const body={enquiry_id:base.id,expected_reference:base.reference,
 slot_id:"2026-11-10T02:00:00.000Z",owner_confirmed_customer_agreement:true,
 owner_acknowledges_no_invitation:true};

test("owner-only policy requires the exact eligible real customer",()=>{
 assert.equal(consultationCustomerGate(base).allowed,true);
 for(const row of [
  {...base,reference:"EWM-F3DC2B4174"},
  {...base,reference:"EWM-AUDIT-TEST-001"},
  {...base,email:"nobody@example.invalid"},
  {...base,do_not_contact:1},
  {...base,contact_consent:0},
  {...base,identity_review_required:1},
  {...base,status:"declined"},
  {...base,stage:"closed"},
  {...base,id:"not-a-real-id"}
 ])assert.equal(consultationCustomerGate(row).allowed,false,JSON.stringify(row));
});
test("exact customer agreement and no-invitation acknowledgement are mandatory",()=>{
 assert.equal(consultationOwnerDecision(body,base).ok,true);
 for(const bad of [
  {...body,expected_reference:"another customer"},
  {...body,enquiry_id:"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"},
  {...body,owner_confirmed_customer_agreement:false},
  {...body,owner_acknowledges_no_invitation:false},
  {...body,slot_id:"garbage"}
 ])assert.equal(consultationOwnerDecision(bad,base).ok,false);
 assert.equal(consultationOwnerDecision(body,{...base,do_not_contact:1}).ok,false);
});
test("protected booking route checks source, same-origin and exact readbacks",async()=>{
 const api=await readFile(new URL("../../functions/api/crm/consultations.ts",import.meta.url),"utf8");
 for(const regex of [
  /requireOwner\(request,env\)/,
  /request\.headers\.get\("Origin"\)!==url\.origin/,
  /consultationOwnerDecision\(body,row\)/,
  /consultationCustomerGate\(row\)/,
  /offerConsultationSlots\(env\)/,
  /createConsultationEvent\(env/,
  /verifyConsultationEvent\(env/,
  /calendar-consultation:/,
  /ON CONFLICT\(id\) DO NOTHING/,
  /customer_notified:false/,
  /record\.event_id!==created\.event_id/
 ])assert.match(api,regex);
 assert.doesNotMatch(api,/sendMail|sendSms|sendUpdates=all|attendees:/);
});
test("guided job presents one explicit booking and a second provider readback",async()=>{
 const [ui,work,helper,today]=await Promise.all([
  readFile(new URL("../../crm/work/consultation.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../crm/work/work.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../functions/api/crm/calendar/_consultations.js",import.meta.url),"utf8"),
  readFile(new URL("../../functions/api/crm/today-summary.ts",import.meta.url),"utf8")
 ]);
 assert.match(ui,/Book this confirmed consultation/);
 assert.match(ui,/owner_confirmed_customer_agreement:true/);
 assert.match(ui,/owner_acknowledges_no_invitation:true/);
 assert.match(ui,/rechecked\.booking\?\.verified!==true/);
 assert.match(work,/renderConsultationJob/);
 assert.match(work,/number===4/);
 assert.match(today,/consultation_calendar_confirmed/);
 assert.match(helper,/sendUpdates=none/);
 assert.match(helper,/eventMatches\(existing\.payload, \{ start, end, reference \}\)/);
 assert.match(helper,/verifyConsultationEvent/);
 assert.doesNotMatch(ui,/localStorage|sessionStorage|innerHTML/);
});


test("a verified booking advances only the identical still-saved booking action",()=>{
 const booked={next_action:"Book consultation",next_action_at:"2026-11-09T00:30:00.000Z"};
 const now=Date.parse("2026-11-06T00:00:00.000Z");
 for(const [start,expected] of [
  ["2026-11-10T23:00:00.000Z","2026-11-10T21:30:00.000Z"],
  ["2026-11-11T02:00:00.000Z","2026-11-11T00:30:00.000Z"],
  ["2026-11-11T04:00:00.000Z","2026-11-11T02:30:00.000Z"]
 ]){
  const next=consultationNextAction(booked,start,now);
  assert.equal(next.next_action,"Prepare confirmed consultation brief");
  assert.equal(next.next_action_at,expected);
  assert.equal(next.expected_action,booked.next_action);
  assert.equal(next.expected_due,booked.next_action_at);
 }
 for(const row of [
  {...booked,next_action:"Send the customer's approved proposal"},
  {...booked,next_action:"Prepare confirmed consultation brief"},
  {...booked,next_action:"Check customer's installation outcome"},
  {...booked,next_action_at:""}
 ])assert.equal(consultationNextAction(row,"2026-11-11T02:00:00.000Z",now),null);
 assert.equal(consultationNextAction(booked,"2026-11-05T02:00:00.000Z",now),null);
});
test("Today change is a source-checked update after CRM and Google readback, never a second booking",async()=>{
 const [api,ui]=await Promise.all([
  readFile(new URL("../../functions/api/crm/consultations.ts",import.meta.url),"utf8"),
  readFile(new URL("../../crm/work/consultation.mjs",import.meta.url),"utf8")
 ]);
 const readback=api.indexOf('if(!saved.record||saved.record.activity_id!==evidenceId');
 const prepare=api.indexOf('const preparation=consultationNextAction(row,slotStart)');
 assert.ok(readback>0&&prepare>readback);
 assert.match(api,/WHERE id=\? AND next_action=\? AND next_action_at=\?/);
 assert.match(api,/today_reconciled:todayReconciled/);
 assert.match(api,/next\?\.next_action===preparation\.next_action/);
 assert.match(ui,/dataSaved\.today_reconciled===true/);
 assert.match(ui,/Do not book again/);
});
