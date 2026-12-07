import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {normaliseBrowserObservation,assuranceBrowserKey}
 from "../../operational-assurance-browser.mjs";

// Only the signed-in owner can submit very small boolean/count observations.
// No D1 queries, no personal details, and max ONE R2 evidence write per
// business area per UTC hour. Reading this cannot trigger customer actions.
type AssuranceEnv=Env&{EWM_MEDIA?:R2Bucket};
const json=(data:unknown,status=200)=>Response.json(data,{status,
 headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestPost:PagesFunction<AssuranceEnv>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||!await requireOwner(request,env))
  return json({ok:false,error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==url.origin)
  return json({ok:false,error:"Use the authenticated live CRM page."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return json({ok:false,error:"Expected a small JSON observation."},415);
 if(!env.EWM_MEDIA?.head||!env.EWM_MEDIA?.put)
  return json({ok:false,error:"Private assurance storage is not configured."},503);
 if(Number(request.headers.get("content-length")||0)>3000)
  return json({ok:false,error:"Observation exceeds the safe size limit."},413);
 let raw:string;
 try{raw=await request.text();if(raw.length>3000)throw Error("oversize");}
 catch{return json({ok:false,error:"Observation exceeds the safe size limit."},413);}
 let parsed:any;
 try{parsed=JSON.parse(raw);}
 catch{return json({ok:false,error:"Observation is not valid JSON."},400);}
 const now=new Date(),observation=normaliseBrowserObservation(parsed,now);
 if(!observation.ok)return json({ok:false,error:observation.error},400);
 const section=observation.section as string;
 const key=assuranceBrowserKey(section),slot=now.toISOString().slice(0,13);
 try{
  const existing=await env.EWM_MEDIA.head(key);
  if(existing?.customMetadata?.slot===slot)
   return json({ok:true,state:"already_recorded_this_hour",section,
    evidence_class:"owner_authenticated_browser_observation_only",
    workflows_certified:0});
  const record={schema:"ewm-assurance-owner-browser-record-v1",section,
   ...observation,stored_at:now.toISOString(),live_host:url.hostname,
   // Cloudflare Access verifies the owner, but the browser is not a
   // separately verified provider and no workflow is certified here.
   source:"authenticated_owner_CRM_browser",workflows_certified:0,
   customer_actions_performed:0};
  await env.EWM_MEDIA.put(key,JSON.stringify(record),{
   httpMetadata:{contentType:"application/json"},
   customMetadata:{slot,section,result:observation.observed_result as string}
  });
  return json({ok:true,state:"saved",section,result:observation.observed_result,
   evidence_class:"owner_authenticated_browser_observation_only",
   workflows_certified:0});
 }catch{
  return json({ok:false,error:"Could not preserve the owner-browser observation."},503);
 }
};