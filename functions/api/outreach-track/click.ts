import type {Env} from "../../_auth";
import {hashTrackingToken,isValidToken,recordEngagement,landingUrl,GENERAL_LANDING} from "../../outreach-engagement.mjs";
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url),token=url.searchParams.get("t")||"";
 let destination=GENERAL_LANDING;
 if(url.hostname==="energywithmark.com.au"&&isValidToken(token)&&env.DB){
  try{
   const digest=await hashTrackingToken(token);
   const row=await env.DB.prepare("SELECT t.campaign_id FROM acquisition_message_tracking t "+
    "JOIN acquisition_outreach_deliveries d ON d.draft_id=t.draft_id AND d.status='sent' "+
    "WHERE t.token_hash=? AND datetime(t.created_at)>=datetime('now','-90 days') LIMIT 1")
    .bind(digest).first<{campaign_id:string}>();
   if(row){
    destination=landingUrl(row.campaign_id);
    await recordEngagement(env.DB,token,"click",request.headers.get("user-agent")||"");
   }
  }catch{ /* the safe first-party destination still works */ }
 }
 return new Response(null,{status:302,headers:{
  "location":destination,"cache-control":"no-store, private, max-age=0",
  "referrer-policy":"no-referrer","x-content-type-options":"nosniff",
  "x-robots-tag":"noindex, nofollow"
 }});
};
