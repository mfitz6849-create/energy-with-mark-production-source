// A NEW campaign may send ONLY when its exact owner-approved scope is
// reflected in the private campaign plan. Legacy V1 outreach is unchanged.
import {checkPlan,effectiveCycle,localDay,EXISTING_CAMPAIGN_ID} from "../../../functions/campaign-directions.mjs";
const KEY="owner/campaign-direction/v1/current.json";
export async function readCampaignSendPlan(env){
 if(!env?.EWM_MEDIA)return null;
 try{
  const source=await env.EWM_MEDIA.get(KEY);
  if(!source)return null;
  const p=await source.json();
  return checkPlan(p)?null:p;
 }catch{return null;}
}
export function campaignSendShare(plan,campaignId,createdBy,now=new Date()){
 const newCampaign=createdBy==="system:campaign-research-preparation";
 const c=plan?.campaigns?.find(c=>c.id===campaignId);
 // Existing non-owned historical campaigns still retain their previous
 // authorisation and are governed by existing sender and policy rules.
 if(!c)return newCampaign?0:null;
 if(c.existing||campaignId===EXISTING_CAMPAIGN_ID)
  return Number.isInteger(c.send_share)?c.send_share:null;
 if(!newCampaign)return 0; // A new campaign cannot borrow a legacy identity.
 const today=localDay(now),cycle=effectiveCycle(c,today);
 if(!cycle||today<cycle.starts||today>=cycle.expires||c.status!=="active"||
  c.sending!=="owner_approved_campaign_scope"||
  !Number.isInteger(c.send_share)||c.send_share<=0)return 0;
 const auth=c.outreach_authorisation;
 if(!auth||Date.parse(auth.approved_at)>now.getTime()||
  Date.parse(auth.expires_at)<=now.getTime())return 0;
 return c.send_share;
}
export function campaignAttemptCap(globalCap,share){
 if(share===null)return null; // existing legacy authority unaffected
 if(!Number.isFinite(share)||share<=0)return 0;
 return Math.max(1,Math.floor(Math.max(0,globalCap)*share/100));
}
