// Owner-only: prepare reviewed sporting club source facts under EXISTING Game On approval.
// Absolutely no Lark API calls or sends. Old generic draft held only after new approved release.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {recoverReviewedClubsForGameOn} from "../../../workers/energy-with-mark-follow-up/src/gameon-club-recovery.js";
type E=Env&{EWM_MEDIA?:R2Bucket;EWM_WORKER_PREVIEW?:string};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner access required."},401);
 if(request.headers.get("origin")!==url.origin)
  return json({error:"Submit from your signed-in CRM."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return json({error:"Expected JSON."},415);
 if(Number(request.headers.get("content-length")||0)>500)return json({error:"Request too large."},413);
 if(!env.DB?.prepare||!env.EWM_MEDIA)return json({error:"CRM storage unavailable."},503);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).byteLength>500)return json({error:"Request too large."},413);
  const body=JSON.parse(raw);
  if(body?.action!=="prepare_verified_gameon"||body?.owner_confirmed!==true)
   return json({error:"Explicit preparation confirmation required."},400);
  const result=await recoverReviewedClubsForGameOn(env);
  if(result.status==="approved_gameon_scope_unavailable"||result.status==="campaign_harm_hold"||
     result.status==="unavailable")
   return json({ok:false,...result,error:"Game On source/approval safeguards prevented preparation."},409);
  return json({ok:true,...result,emails_sent:0,
   note:"Source-verified, already qualified clubs only. Original generic drafts remain preserved as held. All actual sending requires the separate live Lark Sent check."});
 }catch(error){
  console.error("gameon_recovery_failed",error instanceof Error?error.name:"unknown");
  return json({error:"Game On preparation could not be fully verified. Read the CRM draft and release records before retrying; no email was sent here."},503);
 }
};
