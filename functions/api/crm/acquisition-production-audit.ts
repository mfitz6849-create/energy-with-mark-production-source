import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
const answer=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const older="d.status='review_ready' AND NOT EXISTS(SELECT 1 FROM acquisition_events e WHERE e.idempotency_key='draft-release:'||d.id)";
const removable=older+" AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id)";
async function audit(env:Env){
 const [stats,examples,delivery,replies]=await Promise.all([
  env.DB.prepare("SELECT COUNT(*) AS total_drafts,"+
   "SUM(CASE WHEN d.status='held' THEN 1 ELSE 0 END) AS held_drafts,"+
   "SUM(CASE WHEN d.status='review_ready' THEN 1 ELSE 0 END) AS ready_drafts,"+
   "SUM(CASE WHEN "+older+" THEN 1 ELSE 0 END) AS older_ready_without_individual_release,"+
   "SUM(CASE WHEN "+removable+" THEN 1 ELSE 0 END) AS older_ready_without_delivery_attempt,"+
   "SUM(CASE WHEN "+removable+" AND c.status='active' THEN 1 ELSE 0 END) AS older_ready_in_active_campaigns,"+
   "SUM(CASE WHEN d.status='review_ready' AND EXISTS(SELECT 1 FROM acquisition_events e WHERE e.idempotency_key='draft-release:'||d.id) THEN 1 ELSE 0 END) AS individually_released_ready,"+
   "SUM(CASE WHEN d.status='held' AND d.eligibility_snapshot_json LIKE '%owner_approval_pending%' THEN 1 ELSE 0 END) AS held_with_approval_marker "+
   "FROM acquisition_outreach_drafts d JOIN acquisition_campaigns c ON c.id=d.campaign_id").first<Record<string,number|null>>(),
  env.DB.prepare("SELECT d.id,d.subject,p.organization_name,c.name AS campaign_name,c.status AS campaign_status,d.created_at,d.follow_up_number "+
   "FROM acquisition_outreach_drafts d JOIN acquisition_prospects p ON p.id=d.prospect_id "+
   "JOIN acquisition_campaigns c ON c.id=d.campaign_id WHERE "+removable+
   " ORDER BY d.created_at ASC,d.id ASC LIMIT 25").all(),
  env.DB.prepare("SELECT COUNT(*) AS confirmed FROM acquisition_outreach_deliveries WHERE status='sent' AND provider_message_id IS NOT NULL").first<{confirmed:number}>(),
  env.DB.prepare("SELECT COUNT(*) AS confirmed FROM acquisition_events WHERE event_type='reply_received' AND evidence_class='customer_confirmed'").first<{confirmed:number}>()
 ]);
 if(!examples.success||!stats)throw Error("Incomplete live audit");
 const number=(k:string)=>Number(stats[k]||0);
 return {ok:true,observed_at:new Date().toISOString(),
  drafts:{total:number("total_drafts"),held:number("held_drafts"),ready:number("ready_drafts"),
   older_ready_without_individual_release:number("older_ready_without_individual_release"),
   older_ready_without_delivery_attempt:number("older_ready_without_delivery_attempt"),
   older_ready_in_active_campaigns:number("older_ready_in_active_campaigns"),
   individually_released_ready:number("individually_released_ready"),
   held_with_approval_marker:number("held_with_approval_marker")},
  evidence:{provider_confirmed_sends:Number(delivery?.confirmed||0),customer_confirmed_replies:Number(replies?.confirmed||0)},
  older_ready_review_sample:(examples.results||[]).slice(0,25),
  sample_is_complete:number("older_ready_without_delivery_attempt")<26,
  scheduled_production_worker_enabled:"not_independently_verified",
  owner_session_database_readback:true,
  note:"Counts come from live Production D1. An older ready draft without a recorded individual release may be eligible for an active Worker; this is not proof it sent. Sending, reply and source-import totals require separate evidence."};
}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))return answer({error:"Owner access required."},401);
 try{return answer(await audit(env));}
 catch(error){console.error("Production draft audit unavailable",error instanceof Error?error.name:"unknown");return answer({error:"Could not verify the live draft audit."},503);}
};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname))return answer({error:"Owner access required."},401);
 const owner=await requireOwner(request,env);
 if(!owner)return answer({error:"Owner access required."},401);
 if(request.headers.get("origin")!==url.origin)return answer({error:"Owner same-origin request required."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return answer({error:"JSON required."},415);
 if(Number(request.headers.get("content-length")||0)>1000)return answer({error:"Request too large."},413);
 let input:unknown;
 try{const raw=await request.text();if(raw.length>1000)return answer({error:"Request too large."},413);input=JSON.parse(raw);}
 catch{return answer({error:"Invalid JSON."},400);}
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).sort().join("|")!=="action|owner_confirms_hold"||
   (input as Record<string,unknown>).action!=="hold_unreleased_older_drafts"||
   (input as Record<string,unknown>).owner_confirms_hold!==true)
  return answer({error:"Explicit permission to hold older unreleased drafts is required."},400);
 try{
  const prior=await audit(env);
  const count=prior.drafts.older_ready_without_delivery_attempt;
  if(count===0)return answer({...prior,changed:0,result:"No older unreleased, unattempted drafts to hold."});
  const updated=await env.DB.prepare(
   "UPDATE acquisition_outreach_drafts AS d SET status='held',eligibility_snapshot_json="+
   "CASE WHEN json_valid(eligibility_snapshot_json) THEN json_set(eligibility_snapshot_json,'$.owner_approval_pending',json('true'),'$.legacy_reapproval_required',json('true')) "+
   "ELSE '{\"owner_approval_pending\":true,\"legacy_reapproval_required\":true,\"original_evidence_invalid\":true}' END "+
   "WHERE "+removable
  ).run();
  if(!updated.success)throw Error("Draft hold failed");
  const after=await audit(env);
  return answer({...after,changed:Number(updated.meta?.changes||0),
   result:"Older ready drafts without individual release evidence and without a delivery attempt were held. No messages were sent. Previously attempted deliveries and individually approved drafts were not altered. Legacy follow-ups require a separate case-specific review before any possible release."});
 }catch(error){console.error("Owner legacy draft hold unavailable",error instanceof Error?error.name:"unknown");return answer({error:"Could not verify the legacy-draft hold. Check live status before retrying."},503);}
};