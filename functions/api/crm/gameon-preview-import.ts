// Owner-only Game On V2 preview intake during Lark monthly API quota exhaustion.
// No provider calls, no outgoing emails and no change to existing approval gates.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {importOwnerDirectGameOnPreview} from "../../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js";
import {handleGameOnRecoveryReadback} from "./gameon-recovery-status";
type E=Env&{EWM_MEDIA?:R2Bucket;EWM_WORKER_PREVIEW?:string};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"
}});
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner access required."},401);
 if(new URL(request.url).origin!==request.headers.get("origin"))
  return json({error:"Submit this packet from your signed-in CRM."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return json({error:"A Game On V2 JSON packet is required."},415);
 if(Number(request.headers.get("content-length")||0)>24576)
  return json({error:"Game On packet exceeds 24 KB."},413);
 if(!env.DB?.prepare||!env.EWM_MEDIA)
  return json({error:"Private CRM validation/storage is unavailable."},503);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).length>24576)
   return json({error:"Game On packet exceeds 24 KB."},413);
  const packet=JSON.parse(raw);
  // Readback uses the existing owner-authenticated intake route; the JWT
  // and same-origin were checked above. The standalone readback route still
  // verifies owner identity independently and never writes.
  if(packet?.action==="readback")return await handleGameOnRecoveryReadback(request,env,packet,true);
  const outcome=await importOwnerDirectGameOnPreview(env,packet);
  if(outcome.status==="invalid_gameon_contract"||outcome.status==="invalid_source_batch_id")
   return json({error:"Incorrect Game On packet schema, source, ID or contacts."},400);
  if(outcome.status==="stale_instruction_revision")
   return json({error:"Outdated campaign directions. Reverify the original contact evidence and create a new packet using the current revision.",current_revision:outcome.current_revision},409);
  if(outcome.status!=="owner_direct_gameon_processed")
   return json({error:"CRM did not validate the current Game On packet. No contacts were approved and no emails sent.",reason:outcome.status},503);
  return json({ok:true,...outcome});
 }catch(error){
  console.error("gameon_owner_direct_intake_failed",error instanceof SyntaxError?"invalid_json":"validation_or_storage_failure");
  return json({error:"Intake incomplete. Recheck existing CRM records before retrying. No email was sent."},503);
 }
};
