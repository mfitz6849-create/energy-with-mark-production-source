import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// Owner-only readback for the single internal transfer inbox.
// A receipt proves that actual bytes were checked, not social approval,
// lawful outreach permission, a sent assessment, or a provider publication.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {reconcilePrivateStudioReceipts} from "../../internal-transfer-reconcile.mjs";
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const u=new URL(request.url);
 if(!isOwnerApplicationHost(u.hostname)||!await requireOwner(request,env))
  return response({error:"Owner sign-in required."},401);
 try{
  const table=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ewm_internal_transfer_receipts'").first();
  if(!table)return response({status:"awaiting_first_internal_transfer",receipts:0,
   notice:"The private transfer reader has no verified receipt yet. Do not assume files arrived."});
  const [counts,last,failedTable,exactReceipts]=await Promise.all([
   env.DB.prepare("SELECT kind,state,COUNT(*) AS n FROM ewm_internal_transfer_receipts GROUP BY kind,state").all(),
   env.DB.prepare("SELECT transfer_id,kind,state,received_at,reason FROM ewm_internal_transfer_receipts ORDER BY received_at DESC LIMIT 12").all(),
   env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ewm_internal_transfer_errors'").first(),
   env.DB.prepare("SELECT kind,source_id,filename,sha256,byte_size,state,received_at,reason "+
    "FROM ewm_internal_transfer_receipts ORDER BY received_at DESC LIMIT 300").all()
  ]);
  if(exactReceipts.success===false)throw Error("Receipt inventory unavailable.");
  const receiptRows=exactReceipts.results||[];
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return response({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES}=policy;
  const privateMediaRegister=reconcilePrivateStudioReceipts(RECENT_HELD_STUDIO_CANDIDATES,receiptRows);
  const exactReceiptsComplete=receiptRows.length<300;
  // An error on a message that later gained a verified receipt is historical,
  // not an unresolved transfer. Preserve the audit row without alarming the owner.
  let failures:{results:Array<{code:string;n:number}>}={results:[]};
  let resolvedErrorCount=0;
  if(failedTable?.name){
   const [pending,previous]=await Promise.all([
    env.DB.prepare("SELECT e.code,COUNT(*) AS n FROM ewm_internal_transfer_errors e "+
     "WHERE NOT EXISTS (SELECT 1 FROM ewm_internal_transfer_receipts r "+
     "WHERE r.message_id=e.message_id AND r.state IN ('held','verified_private')) "+
     "GROUP BY e.code ORDER BY n DESC LIMIT 8").all<{code:string;n:number}>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM ewm_internal_transfer_errors e "+
     "WHERE EXISTS (SELECT 1 FROM ewm_internal_transfer_receipts r "+
     "WHERE r.message_id=e.message_id AND r.state IN ('held','verified_private'))").first<{n:number}>()
   ]);
   failures={results:pending.results||[]};
   resolvedErrorCount=Number(previous?.n||0);
  }
  const items=(counts.results||[]).map(x=>({
   category:String(x.kind),state:String(x.state),count:Number(x.n||0)
  }));
  const privateMedia=items.filter(x=>["social_artwork","social_video"].includes(x.category)&&x.state==="verified_private")
   .reduce((sum,x)=>sum+x.count,0);
  const heldResearch=items.filter(x=>x.category==="national_prospect_research"&&x.state==="held")
   .reduce((sum,x)=>sum+x.count,0);
  const count=(category:string,state:string)=>items
   .filter(x=>x.category===category&&x.state===state).reduce((sum,x)=>sum+x.count,0);
  return response({status:"readback_available",receipts:items.reduce((sum,x)=>sum+x.count,0),
   private_media_received:privateMedia,research_files_received_held:heldResearch,
   social_videos_verified_private:count("social_video","verified_private"),
   social_artwork_verified_private:count("social_artwork","verified_private"),
   social_packages_held:count("social_post_package","held"),
   library_archives_verified_private:count("library_archive","verified_private"),
   knowledge_hub_files_held:count("knowledge_hub","held"),
   assessment_manifests_held:count("assessment_manifest","held"),
   resolved_previous_error_records:resolvedErrorCount,
   unresolved_transfer_error_records:(failures.results||[]).reduce((sum,x)=>sum+Number(x.n||0),0),
   items,recent:(last.results||[]).map(x=>({kind:x.kind,state:x.state,
    received_at:x.received_at,reason:x.reason})),
   recent_received_files:receiptRows.slice(0,20).map(x=>({
    kind:String(x.kind),source_id:String(x.source_id||""),
    filename:String(x.filename||""),state:String(x.state||""),
    byte_size:Number(x.byte_size||0),received_at:String(x.received_at||""),
    reason:String(x.reason||"")
   })),
   studio_file_register:{...privateMediaRegister,receipt_scan_complete:exactReceiptsComplete},
   transfer_errors:(failures.results||[]).map(x=>({reason:String(x.code),count:Number(x.n||0)})),
   approvals_granted:0,emails_sent:0,social_posts_published:0,
   notice:"Private transfer receipts only. An owner approval and provider readback remain separate."});
 }catch{return response({status:"not_verified",receipts:null,
  notice:"Transfer records could not be checked. Do not assume original files have arrived."},503)}
};
