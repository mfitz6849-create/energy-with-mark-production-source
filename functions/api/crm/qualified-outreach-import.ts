// Existing authenticated owner CRM: direct intake of qualified research WITHOUT Lark Mail.
// Uses the same prospect/contact evidence, suppression and release validator as Lark handoffs.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {importOwnerDirectQualifiedHandoff} from "../../../workers/energy-with-mark-follow-up/src/chatgpt-qualified-handoff.js";
type E=Env&{EWM_MEDIA?:R2Bucket;EWM_WORKER_PREVIEW?:string};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner access required."},401);
 if(new URL(request.url).origin!==request.headers.get("origin"))
  return json({error:"Submit from your signed-in CRM."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return json({error:"Expected a JSON prospect research batch."},415);
 if(Number(request.headers.get("content-length")||0)>24576)
  return json({error:"Batch too large (maximum 24 KB)."},413);
 if(!env.DB?.prepare||!env.EWM_MEDIA)return json({error:"Required private CRM storage is unavailable."},503);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).length>24576)return json({error:"Batch too large."},413);
  const batch=JSON.parse(raw);
  const outcome=await importOwnerDirectQualifiedHandoff(env,batch);
  if(outcome.status==="handoff_schema_invalid")
   return json({error:"Incorrect batch schema, checks, UUID or contacts count."},400);
  if(outcome.status!=="owner_direct_handoff_processed")
   return json({error:"CRM could not validate and save this handoff."},503);
  return json({ok:true,...outcome,external_emails_sent:0,
   note:"Only validated and non-duplicate prospects are queued; no email was sent or Lark called. Held or failed entries remain unapproved."});
 }catch(error){
  console.error("owner_qualified_handoff_failed",
   error instanceof SyntaxError?"invalid_json":"source_validation_or_storage_failure");
  return json({error:"The batch was not fully processed. Recheck the existing CRM records before retrying; no external emails were sent."},503);
 }
};
