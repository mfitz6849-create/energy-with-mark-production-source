// Private read-only fallback when remote desktop/Cloudflare CLI is unavailable.
// Uses the same validated Cloudflare Access owner identity as the existing CRM.
// Never sends mail, changes a prospect, exposes mail content or turns on outreach.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {readMailSystemSnapshot} from "../../../functions/mail-system-readback.mjs";

const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{
 "cache-control":"private, no-store",
 "x-content-type-options":"nosniff",
 "referrer-policy":"no-referrer",
 "x-robots-tag":"noindex, nofollow"
}});
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||
    !(await requireOwner(request,env)))
  return reply({ok:false,error:"Owner sign-in required."},401);
 try{
  const snapshot=await readMailSystemSnapshot(env.DB,new Date());
  return reply({ok:true,...snapshot});
 }catch{
  // Fail closed and return no potentially partial or misleading counts.
  return reply({ok:false,error:"Production mail readback unavailable. Sending readiness is not established."},503);
 }
};
