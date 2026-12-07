// One bounded R2 metadata listing; no D1 prospect scan on campaign page.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
type E=Env&{EWM_MEDIA?:R2Bucket};
const json=(d:unknown,s=200)=>Response.json(d,{status:s,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const PREFIX="owner/campaign-direction/v1/receipts/";
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({error:"Private campaign receipt storage unavailable."},503);
 try{
  const all=await env.EWM_MEDIA.list({prefix:PREFIX,limit:200,include:["customMetadata"]});
  const rows=all.objects.map(x=>x.customMetadata||{}).filter((m:any)=>
   typeof m.campaign_id==="string"&&typeof m.status==="string").map((m:any)=>({
    campaign_id:m.campaign_id,batch_id:m.batch_id,received_at:m.received_at,status:m.status,
    records:Number(m.records)||0,external_emails_sent:0
   })).sort((a:any,b:any)=>String(b.received_at).localeCompare(String(a.received_at)));
  const campaign=new URL(request.url).searchParams.get("campaign_id");
  const filtered=campaign?rows.filter(x=>x.campaign_id===campaign):rows;
  return json({ok:true,receipts:filtered.slice(0,40),limited:all.truncated||filtered.length>40,
   observed_at:new Date().toISOString(),
   note:"Private CRM research receipts, not qualified contacts, prospecting emails sent, or customer replies."});
 }catch{return json({error:"Campaign receipts could not be checked; no success is assumed."},503);}
};