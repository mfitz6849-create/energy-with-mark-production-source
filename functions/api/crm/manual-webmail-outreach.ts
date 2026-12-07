// Owner-only temporary Lark webmail fallback. NO Lark API calls or automated sends.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {manualWebmailView,manualWebmailReserve,manualWebmailFinish}
  from "../../../workers/energy-with-mark-follow-up/src/manual-webmail-outreach.js";
type E=Env&{EWM_MEDIA?:R2Bucket;EWM_WORKER_PREVIEW?:string};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
async function authorized(request:Request,env:E){
 return isOwnerApplicationHost(new URL(request.url).hostname)&&!!(await requireOwner(request,env));
}
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await authorized(request,env))return json({error:"Owner access required."},401);
 if(!env.DB?.prepare||!env.EWM_MEDIA)return json({error:"CRM storage unavailable."},503);
 try{
  const data=await manualWebmailView(env);
  return json({ok:true,...data,provider_api_not_used:true,
   note:"Manual Lark webmail only. Candidate has passed current CRM checks, but review live Lark Inbox and Sent before reserving and sending."});
 }catch(error){
  console.error("owner_manual_webmail_view_failed",error instanceof Error?error.message:"unknown");
  return json({error:"Could not verify the manual email queue. No customer email was sent."},503);
 }
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!await authorized(request,env))return json({error:"Owner access required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)
  return json({error:"Submit only from your signed-in CRM."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return json({error:"Expected JSON."},415);
 if(Number(request.headers.get("content-length")||0)>3000)
  return json({error:"Request too large."},413);
 if(!env.DB?.prepare||!env.EWM_MEDIA)return json({error:"CRM storage unavailable."},503);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).length>3000)return json({error:"Request too large."},413);
  const body=JSON.parse(raw);
  if(!body||typeof body!=="object"||Array.isArray(body)||body.confirmed!==true)
   return json({error:"Owner confirmation is required."},400);
  const id=String(body.id||"");
  let outcome;
  if(body.action==="reserve"){
   outcome=await manualWebmailReserve(env,id,body.checked_live_mail===true);
  }else if(body.action==="sent"||body.action==="uncertain"){
   outcome=await manualWebmailFinish(env,id,body.action,{
    observed_sent_folder:body.observed_sent_folder===true,
    native_signature_portrait_confirmed:body.native_signature_portrait_confirmed===true,
    recipient:body.recipient,subject:body.subject});
  }else return json({error:"Unsupported action."},400);
  if(!["reserved","sent_owner_verified","uncertain"].includes(outcome.status))
   return json({ok:false,...outcome,error:outcome.status},409);
  return json({ok:true,...outcome,provider_api_not_used:true,external_emails_sent_by_crm:0});
 }catch(error){
  console.error("owner_manual_webmail_write_failed",error instanceof Error?error.message:"unknown");
  return json({error:"CRM could not safely record this action. Review the exact draft before retrying."},503);
 }
};
