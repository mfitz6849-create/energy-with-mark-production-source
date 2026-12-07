// Owner-only customer consultation booking. No customer invitation, email or SMS.
// An explicit owner click is required for any Google Calendar write.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {consultationCustomerGate,consultationOwnerDecision,consultationNextAction,ENQUIRY_UUID} from "../../consultation-owner-policy.mjs";
import {offerConsultationSlots,createConsultationEvent,verifyConsultationEvent} from "./calendar/_consultations.js";

const json=(value:unknown,status=200)=>Response.json(value,{
 status,headers:{"cache-control":"private,no-store","x-content-type-options":"nosniff"}
});
type Customer={id:string;reference:string;email:string;contact_consent:number;
 identity_review_required:number;status:string;opportunity_id:string;stage:string;do_not_contact:number;
 next_action:string;next_action_at:string};
async function customer(env:Env,id:string):Promise<Customer|null>{
 const sql="SELECT e.id,e.reference,e.email,e.contact_consent,e.identity_review_required,"+
  "e.status,e.opportunity_id,o.stage,o.next_action,o.next_action_at,p.do_not_contact FROM enquiries e "+
  "JOIN opportunities o ON o.id=e.opportunity_id JOIN people p ON p.id=e.person_id "+
  "WHERE e.id=? LIMIT 1";
 return await env.DB.prepare(sql).bind(id).first<Customer>()||null;
}
function decodedEvent(row:{id:string;details_json:string|null;occurred_at:string}|null){
 if(!row)return null;
 try{
  const d=JSON.parse(String(row.details_json||"{}"));
  if(typeof d.event_id!=="string"||typeof d.slot_start!=="string"||
    typeof d.slot_end!=="string"||typeof d.reference!=="string")return null;
  return {activity_id:row.id,event_id:d.event_id,reference:d.reference,
    start:d.slot_start,end:d.slot_end,recorded_at:row.occurred_at};
 }catch{return null;}
}
async function savedBooking(env:Env,id:string){
 const sql="SELECT id,details_json,occurred_at FROM activity_events "+
  "WHERE enquiry_id=? AND event_type='consultation_calendar_confirmed' "+
  "ORDER BY occurred_at DESC LIMIT 1";
 const event=await env.DB.prepare(sql).bind(id).first<{
  id:string;details_json:string|null;occurred_at:string}>();
 return {exists:!!event,record:decodedEvent(event||null)};
}
function providerError(error:unknown){
 const code=error instanceof Error?error.message:"";
 const known=["calendar_not_configured","calendar_not_connected","calendar_owner_mismatch",
  "reauthorization_required","calendar_read_scope_missing","calendar_write_scope_missing",
  "calendar_private_blocks_unavailable","calendar_private_blocks_truncated",
  "calendar_availability_unavailable"].includes(code);
 return json({error:known?code:"Consultation evidence could not be checked. No booking is claimed."},
  known&&["calendar_not_connected","calendar_not_configured","calendar_write_scope_missing"].includes(code)?409:503);
}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner access required."},401);
 const id=url.searchParams.get("enquiry_id")||"";
 if(!ENQUIRY_UUID.test(id))return json({error:"Choose one saved customer enquiry."},400);
 try{
  const row=await customer(env,id);
  if(!row)return json({error:"The exact customer was not found."},404);
  const gate=consultationCustomerGate(row);
  const saved=await savedBooking(env,id);
  if(saved.exists&&!saved.record)
   return json({ok:true,enquiry_id:id,reference:row.reference,can_book:false,slots:[],
    reason:"Existing booking evidence is incomplete. Reconcile CRM with Calendar before another appointment.",
    booking:{verified:false}});
  if(saved.record){
   const exact=saved.record;
   if(exact.reference!==row.reference)
    return json({ok:true,enquiry_id:id,reference:row.reference,can_book:false,slots:[],
     reason:"Existing booking identity differs from the customer. Reconcile before another appointment.",
     booking:{verified:false}});
   if(!gate.allowed)
    return json({ok:true,enquiry_id:id,reference:row.reference,can_book:false,slots:[],
     reason:gate.reason,booking:{...exact,verified:false}});
   const check=await verifyConsultationEvent(env,{
    enquiryId:id,reference:row.reference,start:exact.start,end:exact.end});
   const verified=check.verified===true&&check.event_id===exact.event_id;
   return json({ok:true,enquiry_id:id,reference:row.reference,can_book:false,slots:[],
    reason:verified?"The exact appointment is confirmed.":"Calendar and CRM evidence disagree. Do not book or claim completion.",
    booking:{...exact,verified,calendar_email:verified?check.calendar_email:null,
     today_reconciled:row.next_action==="Prepare confirmed consultation brief"}});
  }
  if(!gate.allowed)
   return json({ok:true,enquiry_id:id,reference:row.reference,can_book:false,slots:[],
    reason:gate.reason,booking:null});
  const offered=await offerConsultationSlots(env);
  return json({ok:true,enquiry_id:id,reference:row.reference,can_book:true,
   slots:offered.slots,expires_at:offered.expires_at,calendar_email:offered.calendar_email,
   reason:"Book only after the customer agreed to the exact time. No customer invitation or message will be sent.",
   booking:null});
 }catch(error){return providerError(error);}
};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||request.headers.get("Origin")!==url.origin||
   !(await requireOwner(request,env)))
  return json({error:"Owner sign-in and same-origin action required."},401);
 if((request.headers.get("content-type")||"").split(";")[0].trim()!=="application/json")
  return json({error:"Send a valid booking decision."},415);
 const length=Number(request.headers.get("content-length")||0);
 if(length>2048)return json({error:"Booking decision too large."},413);
 let body:any;
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).length>2048)return json({error:"Booking decision too large."},413);
  body=JSON.parse(raw);
 }catch{return json({error:"Invalid booking decision."},400);}
 const id=String(body?.enquiry_id||"");
 if(!ENQUIRY_UUID.test(id))return json({error:"Choose one saved customer enquiry."},400);
 let row:Customer|null;
 try{row=await customer(env,id);}catch{return json({error:"Cannot verify customer identity."},503);}
 if(!row)return json({error:"The exact customer was not found."},404);
 const decision=consultationOwnerDecision(body,row);
 if(!decision.ok)return json({error:decision.error},400);
 try{
  const current=await savedBooking(env,id);
  if(current.exists&&(!current.record||current.record.start!==decision.slot_id))
   return json({error:"A different appointment is recorded. Reconcile before making another."},409);
  const slotStart=new Date(decision.slot_id).toISOString();
  const slotEnd=new Date(Date.parse(slotStart)+45*60_000).toISOString();
  // An existing exact Google event may be missing its CRM record after a partial
  // write failure. Recover it before checking whether its OWN busy time is free.
  if(!current.exists){
   const existing=await verifyConsultationEvent(env,{
    enquiryId:id,reference:row.reference,start:slotStart,end:slotEnd});
   if(!existing.verified){
    const offer=await offerConsultationSlots(env);
    if(!offer.slots.some((slot:any)=>slot.slot_id===decision.slot_id))
     return json({error:"That appointment is no longer available. Refresh the choices."},409);
   }
  }
  const created=await createConsultationEvent(env,{
   enquiryId:id,reference:row.reference,email:row.email,start:slotStart,end:slotEnd});
  if(!created.booked)return json({error:"Appointment no longer available. Nothing was booked."},409);
  const verified=await verifyConsultationEvent(env,{
   enquiryId:id,reference:row.reference,start:slotStart,end:slotEnd});
  if(!verified.verified||verified.event_id!==created.event_id)
   return json({error:"Calendar was updated but readback failed. Check Calendar; do not click Book again."},503);
  const occurredAt=new Date().toISOString();
  const evidenceId="calendar-consultation:"+created.event_id;
  const details=JSON.stringify({workflow:"consultation_calendar/v1",event_id:created.event_id,
   reference:row.reference,slot_start:slotStart,slot_end:slotEnd,
   calendar_email:created.calendar_email,customer_agreement_attested_by_owner:true,
   customer_notified:false,provider_verified:true});
  const insert="INSERT INTO activity_events "+
   "(id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) "+
   "VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING";
  await env.DB.prepare(insert).bind(evidenceId,id,row.opportunity_id,
   "consultation_calendar_confirmed","Confirmed consultation on primary owner Calendar",
   details,occurredAt).run();
  const saved=await savedBooking(env,id);
  if(!saved.record||saved.record.activity_id!==evidenceId||
    saved.record.event_id!==created.event_id||saved.record.start!==slotStart||
    saved.record.reference!==row.reference)
   return json({error:"Calendar event exists, but CRM record is unconfirmed. Do not book again."},503);
  // Advance only the SAME saved booking task that the owner originally saw.
  // A concurrently changed task must never be overwritten. A failure here
  // cannot undo a real Calendar event; disclose it rather than ask for a retry.
  const preparation=consultationNextAction(row,slotStart);
  let todayReconciled=false;
  if(preparation){
   try{
    await env.DB.prepare("UPDATE opportunities SET next_action=?,next_action_at=?,updated_at=? "+
      "WHERE id=? AND next_action=? AND next_action_at=?")
      .bind(preparation.next_action,preparation.next_action_at,occurredAt,
        row.opportunity_id,preparation.expected_action,preparation.expected_due).run();
    const next=await env.DB.prepare("SELECT next_action,next_action_at FROM opportunities WHERE id=? LIMIT 1")
      .bind(row.opportunity_id).first<{next_action:string;next_action_at:string}>();
    todayReconciled=next?.next_action===preparation.next_action &&
      next?.next_action_at===preparation.next_action_at;
   }catch{
    todayReconciled=false;
   }
  }else if(row.next_action==="Prepare confirmed consultation brief"){
   todayReconciled=true;
  }
  return json({ok:true,status:"confirmed",enquiry_id:id,
   event_id:created.event_id,start:slotStart,end:slotEnd,verified:true,
   today_reconciled:todayReconciled,
   customer_notified:false,already_booked:created.already_booked===true});
 }catch(error){
  console.error("Consultation booking reconciliation failed",error instanceof Error?error.name:"unknown");
  return providerError(error);
 }
};
