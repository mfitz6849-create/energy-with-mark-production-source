// Owner-only readback: distinguish authenticated Lark connection from actual usability.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner access required."},401);
 try{
  const row=await env.DB.prepare("SELECT status,last_error_code,last_synced_at,updated_at FROM lark_mail_connection WHERE id=1").first<{
   status:string;last_error_code:string|null;last_synced_at:string|null;updated_at:string|null
  }>();
  if(!row)return json({ok:true,state:"not_connected",blocked:true,message:"Business email is not connected."});
  const quota=row.last_error_code==="mail_99991403";
  const otherError=!!row.last_error_code&&!quota;
  const state=quota?"lark_api_quota_exhausted":
   row.status==="reauthorization_required"?"reauthorization_required":
   otherError?"mail_sync_error":row.status==="connected"?"connected":"not_connected";
  return json({ok:true,state,blocked:state!=="connected",last_synced_at:row.last_synced_at,
   checked_at:new Date().toISOString(),
   message:quota?"Outreach blocked: Lark API monthly-call allowance is exhausted. The system is reducing retry calls. Prospect emails will remain held until mailbox verification works again.":
    state==="connected"?"No current mail error recorded; provider sends are still verified separately.":
    state==="reauthorization_required"?"Lark needs owner reauthorisation.":
    "Lark mail sync needs attention; outreach sending remains protected."});
 }catch{return json({error:"Mail health cannot be verified. No sending is inferred."},503);}
};
