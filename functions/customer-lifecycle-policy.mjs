// Customer lifecycle stored as owner decisions in existing customer_relationship_events.
// No schema migration, parallel task store or messages to the customer.
const YMD=/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
export const CLOSE_REASONS=Object.freeze({
 follow_up_later:"Interested — contact again later",
 not_ready_no_date:"Not ready — no date agreed",
 not_interested:"Not interested",
 other_provider:"Chose another provider",
 completed:"Work completed",
 unsuitable:"Not suitable",
 do_not_contact:"Requested no further contact",
 other:"Other reason"
});
export const VALID_STATUSES=new Set(["active","follow_up_later","closed","do_not_contact"]);
export function validDay(day){
 if(typeof day!=="string"||!YMD.test(day))return false;
 const d=new Date(day+"T12:00:00Z");
 return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===day;
}
export function followingWorkday(day){
 if(!validDay(day))return null;
 const d=new Date(day+"T12:00:00Z");
 while([0,6].includes(d.getUTCDay()))d.setUTCDate(d.getUTCDate()+1);
 return d.toISOString().slice(0,10);
}
export function melbourneDay(now=new Date()){
 const d=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{
  timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(now).map(p=>[p.type,p.value]));
 return d.year+"-"+d.month+"-"+d.day;
}
export function decisionForClose(reason,requestedDay,note,now=new Date()){
 if(!Object.hasOwn(CLOSE_REASONS,reason))return{error:"Choose why this customer is being closed or paused."};
 if(typeof note!=="string"||note.trim().length>1000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(note))
  return{error:"Keep your note to 1,000 characters or fewer."};
 const today=melbourneDay(now);
 if(reason==="follow_up_later"){
  if(!validDay(requestedDay)||requestedDay<=today)
   return{error:"Choose a future follow-up date agreed with the customer."};
  const effective=followingWorkday(requestedDay);
  return{record_kind:"customer_lifecycle",status:"follow_up_later",reason,reason_label:CLOSE_REASONS[reason],
   agreed_day:requestedDay,followup_day:effective,note:note.trim(),owner_action_required:true};
 }
 return{record_kind:"customer_lifecycle",
  status:reason==="do_not_contact"?"do_not_contact":"closed",
  reason,reason_label:CLOSE_REASONS[reason],
  agreed_day:null,followup_day:null,note:note.trim(),owner_action_required:false};
}
export function interpretLifecycle(row){
 if(!row?.details_json)return{status:"active",reason:null,reason_label:null,followup_day:null,agreed_day:null,note:"",event_id:null};
 try{
  const j=JSON.parse(row.details_json);
  if(j?.record_kind!=="customer_lifecycle"||!VALID_STATUSES.has(j.status))
   throw Error("Invalid lifecycle record");
  return{status:j.status,reason:j.reason||null,reason_label:j.reason_label||null,
   followup_day:validDay(j.followup_day)?j.followup_day:null,
   agreed_day:validDay(j.agreed_day)?j.agreed_day:null,note:typeof j.note==="string"?j.note:"",
   event_id:row.id,changed_at:row.occurred_at};
 }catch{
  // Fail closed, not silently active, when a lifecycle record is malformed.
  return{status:"unverified",reason:null,followup_day:null,agreed_day:null,note:"",
   event_id:row.id,changed_at:row.occurred_at};
 }
}
