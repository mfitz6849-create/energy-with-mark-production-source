// Social post state for the owner's business dashboard and publishing handoff.
// A private Work receipt is a report. Only a verified D1 provider readback or an
// owner-authenticated exact provider-page match can confirm a schedule. A
// schedule readback never confirms publication.
const APPROVED=new Set(["approved_pending_handoff","handoff_pending","reported_unverified"]);
const POSTED=new Set(["published","published_verified"]);
const SCHEDULED=new Set(["scheduled","scheduled_verified"]);
const reported=(r)=>r&&["scheduled","published"].includes(r.outcome);

export function classifySocialPublishingItem({batchStatus,workReceipt=null,providerReceipt=null,now=new Date(),publishAt=""}={}){
 const p=providerReceipt||null,w=workReceipt||null;
 if(batchStatus==="pending_owner_approval")return {state:"awaiting_owner_approval",next_action:"Owner reviews the final post once",owner_action:true,provider_verified:false};
 if(batchStatus==="held")return {state:"producer_correction_requested",next_action:"Producer corrects and returns a complete new revision",owner_action:false,provider_verified:false};
 if(!APPROVED.has(batchStatus))return {state:"archived_or_cancelled",next_action:"No publishing action",owner_action:false,provider_verified:false};
 // Provider ID status is handled separately. A provider-page schedule check
 // confirms the schedule only; publication still requires a public provider readback.
 if(["provider_readback_verified","provider_ui_readback_verified"].includes(p?.evidence_class)&&
    typeof p.verified_at==="string"&&p.verified_at.length>5){
  if(POSTED.has(p.reported_state))return {state:"published_provider_confirmed",next_action:"Measure real reach, visits and enquiries",owner_action:false,provider_verified:true};
  if(SCHEDULED.has(p.reported_state))return {state:"scheduled_provider_confirmed",next_action:"Check publication after the agreed time",owner_action:false,provider_verified:true};
 }
 if(w?.outcome==="published"||p?.reported_state==="published")
  return {state:"published_reported_unverified",next_action:"Check the real public provider post before counting publication",owner_action:false,provider_verified:false};
 if(w?.outcome==="scheduled"||p?.reported_state==="scheduled")
  return {state:"scheduled_reported_unverified",next_action:"Match the scheduled item with the provider; do not schedule twice",owner_action:false,provider_verified:false};
 const when=Date.parse(publishAt);
 if(Number.isFinite(when)&&now instanceof Date&&Number.isFinite(now.getTime())&&when<=now.getTime()+20*60000)
  return {state:"approval_time_expired",next_action:"Prepare a new exact publishing time for owner review; do not publish late",owner_action:false,provider_verified:false};
 if(w?.outcome==="held"||w?.outcome==="failed")
  return {state:"publishing_route_blocked",next_action:"Resolve the recorded provider fault and check for earlier scheduled items",owner_action:false,provider_verified:false};
 return {state:"approved_awaiting_schedule",next_action:"Use one eligible existing provider, avoiding duplicate schedules",owner_action:false,provider_verified:false};
}
export function socialPublishingSummary(items){
 const counts={awaiting_owner_approval:0,producer_correction_requested:0,approved_awaiting_schedule:0,
  approval_time_expired:0,publishing_route_blocked:0,scheduled_reported_unverified:0,
  published_reported_unverified:0,scheduled_provider_confirmed:0,published_provider_confirmed:0,
  archived_or_cancelled:0};
 const pendingApprovals=new Set();
 for(let i=0;i<items.length;i++){
  const x=items[i];if(Object.hasOwn(counts,x.state))counts[x.state]++;
  if(x.state==="awaiting_owner_approval")pendingApprovals.add(String(x.batch_id||"unknown-"+i));
 }
 return {...counts,posts_total:items.length,
  provider_verified_live:counts.published_provider_confirmed,
  approval_decisions_needed:pendingApprovals.size,
  system_scheduling_work:counts.approved_awaiting_schedule+counts.publishing_route_blocked+counts.approval_time_expired,
  reports_needing_provider_readback:counts.scheduled_reported_unverified+counts.published_reported_unverified};
}

