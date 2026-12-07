// Private on-demand campaign research readback, using R2 metadata only.
// This is NOT the contact-ready prospect table; it never writes D1.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
type E=Env&{EWM_MEDIA?:R2Bucket};
const PREFIX="owner/campaign-direction/v1/";
const ID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({error:"Private research storage unavailable."},503);
 const campaignId=new URL(request.url).searchParams.get("campaign_id")||"";
 if(!ID.test(campaignId))return json({error:"Choose a valid campaign."},400);
 try{
  const pages=await env.EWM_MEDIA.list({prefix:PREFIX+"receipts/",limit:200,include:["customMetadata"]});
  const matches=pages.objects.map(x=>x.customMetadata||{})
   .filter((m:any)=>m.campaign_id===campaignId&&ID.test(String(m.batch_id||""))&&m.status==="research_saved")
   .sort((a:any,b:any)=>String(b.received_at).localeCompare(String(a.received_at)));
  // Cap per owner view to 6 recent small packets, max 48 research records.
  const mostRecent=matches.slice(0,6);
  const objects=await Promise.all(mostRecent.map((m:any)=>env.EWM_MEDIA!.get(PREFIX+"research/"+m.batch_id+".json")));
  const rows:any[]=[];
  for(let i=0;i<objects.length;i++){
   const object=objects[i];if(!object)continue;
   const entry=await object.json<any>();
   if(entry.status!=="research_only_unapproved_for_sending"||entry.recipient_campaign_id!==campaignId||
    !Array.isArray(entry.research)||entry.research.length>8)continue;
   for(const item of entry.research){
    if(!item||typeof item.business!=="string"||typeof item.why!=="string"||
     typeof item.next_step!=="string"||typeof item.source_url!=="string")continue;
    rows.push({business:item.business.slice(0,160),why:item.why.slice(0,600),
     next_step:item.next_step.slice(0,500),
     checked_at:String(item.checked_at||"").slice(0,10),
     source_url:/^https:\/\/[^\s]+$/i.test(item.source_url)?item.source_url:null,
     batch_id:entry.batch_id});
   }
  }
  return json({ok:true,campaign_id:campaignId,items:rows.slice(0,48),
   displayed:rows.length,limited:pages.truncated||matches.length>6,
   note:"Source-backed research saved privately. No contact-ready or marketing permission conclusion and no external emails sent."});
 }catch{
  return json({error:"Private campaign research could not be read; no research count is assumed."},503);
 }
};
