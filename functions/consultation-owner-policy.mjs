// Authoritative owner-only consultation booking gates.
// Merely saving a lead or a draft assessment never authorises a calendar booking.
export const ENQUIRY_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SYNTHETIC_REF=/^EWM-AUDIT-TEST-|^EWM-F3DC2B4174$|(?:^|[-_])SYNTHETIC(?:[-_]|$)/i;
export function consultationCustomerGate(row){
 if(!row||!ENQUIRY_UUID.test(String(row.id||"")))return {allowed:false,reason:"Customer enquiry not verified."};
 if(SYNTHETIC_REF.test(String(row.reference||""))||/\.invalid$/i.test(String(row.email||"")))
   return {allowed:false,reason:"Internal test enquiry: no customer appointments may be created."};
 if(Number(row.contact_consent)!==1||Number(row.do_not_contact)===1)
   return {allowed:false,reason:"Customer contact permission is absent or contact is prohibited."};
 if(Number(row.identity_review_required)===1)
   return {allowed:false,reason:"Customer identity must be verified before booking."};
 if(["closed","closed_not_proceeding","declined","complete"].includes(String(row.status||"").toLowerCase())||
    ["closed","closed_not_proceeding","declined","complete"].includes(String(row.stage||"").toLowerCase()))
   return {allowed:false,reason:"This customer opportunity is no longer active."};
 return {allowed:true,reason:"Owner may choose a time after confirming actual customer agreement."};
}
export function consultationOwnerDecision(body,row){
 if(!body||typeof body!=="object")return {ok:false,error:"Choose an actual saved customer appointment."};
 if(body.enquiry_id!==row?.id||body.expected_reference!==row?.reference)
   return {ok:false,error:"Customer identity changed; reopen the exact job."};
 if(typeof body.slot_id!=="string"||body.slot_id.length>40||!Number.isFinite(Date.parse(body.slot_id)))
   return {ok:false,error:"Choose a valid offered appointment time."};
 if(body.owner_confirmed_customer_agreement!==true||body.owner_acknowledges_no_invitation!==true)
   return {ok:false,error:"Confirm the customer's actual agreement and that no invitation will be sent."};
 const gate=consultationCustomerGate(row);
 if(!gate.allowed)return {ok:false,error:gate.reason};
 return {ok:true,slot_id:body.slot_id};
}


// After an actual verified booking, a stale "Book consultation" Today task should
// become a single preparation task. Never overwrite a different saved owner action.
export function consultationNextAction(row, slotStart, now = Date.now()) {
 const current=String(row?.next_action||"");
 const currentAt=String(row?.next_action_at||"");
 const isBookingInstruction=/\b(?:book|arrange|schedule|confirm|coordinate)\b/i.test(current)
   && /\b(?:consultation|appointment|call)\b/i.test(current);
 if(!isBookingInstruction||!currentAt)return null;
 const starts=Date.parse(slotStart);
 if(!Number.isFinite(starts)||starts<=now)return null;
 // Booking options begin at 10:00, 13:00, 15:00 Melbourne on workdays.
 // Ninety minutes before means 08:30, 11:30, or 13:30 on the same workday.
 const prep=starts-90*60_000;
 if(prep<=now)return null;
 return {
  expected_action:current,expected_due:currentAt,
  next_action:"Prepare confirmed consultation brief",
  next_action_at:new Date(prep).toISOString(),
 };
}
