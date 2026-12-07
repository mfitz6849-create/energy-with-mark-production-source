// Read-only owner view of the existing scheduled Production-to-Publishing
// Manager queue. Never a provider publishing or approval endpoint.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
type E=Env&{DB:D1Database};
const response=(v:unknown,s=200)=>Response.json(v,{status:s,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"
}});
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||!await requireOwner(request,env))
  return response({error:"Owner sign-in required."},401);
 try{
  const exists=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' "+
   "AND name='ewm_social_production_queue'").first<{name:string}>();
  if(!exists?.name)return response({status:"awaiting_initial_manager_run",items:[],
   notice:"The Production manager has not completed its first scheduled inventory. No publishing actions occurred."});
  const data=await env.DB.prepare("SELECT id,source_id,kind,title,sha256,stage,priority,"+
   "next_action,blockers_json,detail,approval_needed,original_confirmed,"+
   "content_approved,last_seen_at FROM ewm_social_production_queue "+
   "WHERE active=1 ORDER BY priority ASC,stage ASC,title ASC LIMIT 150").all();
  if(data.success===false)return response({status:"unavailable",items:[],
   notice:"The current production work could not be checked. No completed posts are assumed."},503);
  const fullInventory=(data.results||[]).map((r:any)=>{
   let blockers:string[]=[];try{
    const decoded=JSON.parse(r.blockers_json||"[]");
    if(Array.isArray(decoded))blockers=decoded.slice(0,8).map(String);
   }catch{}
   return {id:String(r.id),source_id:String(r.source_id||""),kind:String(r.kind),
    title:String(r.title),stage:String(r.stage),priority:Number(r.priority),
    next_action:String(r.next_action),blockers,approval_needed:Boolean(r.approval_needed),
    original_confirmed:Boolean(r.original_confirmed),content_approved:Boolean(r.content_approved),
    last_seen_at:String(r.last_seen_at),scheduled:false,published:false};
  });
  // Historical trusted catalogue rows are SOURCE REFERENCES, not jobs that
  // the owner or producer should repeat. Preserve them in D1 and in a
  // separate audit count; only genuine actionable work appears in the UI.
  const historic=fullInventory.filter(x=>x.stage==="original_not_received");
  const items=fullInventory.filter(x=>x.stage!=="original_not_received");
  return response({
   status:"production_queue_available",observed_at:new Date().toISOString(),
   count:items.length,limit:150,partial_list:fullInventory.length===150,
   summary:{
    approved_video_finishing:items.filter(x=>x.stage==="approved_release_checks").length,
    received_artwork_to_finish:items.filter(x=>x.stage==="post_package_needed").length,
    source_files_missing:historic.length,
    complete_packages_to_check:items.filter(x=>x.stage==="package_validation_needed").length,
    finished_batches_awaiting_owner:items.filter(x=>x.stage==="owner_schedule_review").length,
    owner_video_content_to_review:items.filter(x=>x.stage==="owner_content_review").length,
    approved_batches_awaiting_scheduling:items.filter(x=>["scheduling_pending","scheduling_partially_reported"].includes(x.stage)).length,
    provider_results_to_verify:items.filter(x=>x.stage==="provider_readback_pending").length,
    owner_changes_returned_to_production:items.filter(x=>x.stage==="producer_correction_requested").length,
    inactive_catalogue_source_references:historic.length
   },
   items,
   scope:"production_current_catalogue_plus_private_receipts_and_saved_batch_decisions",
   no_new_content_approvals:true,no_publication_claims:true,
   notice:"These are production tasks, not a second approval queue. Content approvals are preserved. Rights and public publication evidence remain separate."
  });
 }catch{return response({status:"unavailable",items:[],
  notice:"Production queue cannot be read. Nothing is assumed ready or published."},503);}
};
