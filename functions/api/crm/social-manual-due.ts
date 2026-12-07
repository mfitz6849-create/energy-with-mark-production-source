// Recent past-due approved posts: owner can report an ALREADY completed manual action.
// This endpoint never makes an expired post eligible for a new schedule.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {sha256} from "../../social-content-policy.mjs";
import {studioArtworkReference} from "../../studio-social-media-bridge.mjs";
import {loadPrivateSocialSchedule} from "../../private-social-schedule.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const json=(x:unknown,s=200)=>Response.json(x,{status:s,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const platforms=new Set(["facebook","instagram","tiktok","youtube","linkedin"]);
const melbourneLocal=(value:string)=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Australia/Melbourne",
  year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})
  .formatToParts(new Date(value)).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":00";
};
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner sign-in required."},401);
 if(!env.DB||!env.EWM_MEDIA)return json({error:"Manual report check cannot access the private CRM records."},503);
 try{
  const privateSchedule=await loadPrivateSocialSchedule(env.EWM_MEDIA);
  if(!privateSchedule)return json({error:"Private historical social schedule evidence unavailable; no posting action is certified."},503);
  const {metricool:METRICOOL_SCHEDULED_SNAPSHOT,ownerPlan:OWNER_SOCIAL_CAMPAIGN_SCHEDULE}=privateSchedule;
  const rows=await env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256 FROM social_batches WHERE status IN ('approved_pending_handoff','handoff_pending','reported_unverified') ORDER BY approved_at DESC LIMIT 12").all<any>();
  if(!rows.success)return json({error:"Approved post records could not be checked."},503);
  const now=Date.now(),start=now-7*86400000;
  const items:any[]=[];
  const knownMetricool=new Set((METRICOOL_SCHEDULED_SNAPSHOT.records||[]).filter((x:any)=>x.state==="PENDING").map((x:any)=>x.network+"|"+x.date_time));
  const knownNative=new Set((OWNER_SOCIAL_CAMPAIGN_SCHEDULE.records||[]).filter((x:any)=>x.route==="native").map((x:any)=>x.date+"T"+x.time+":00"));
  for(const batch of rows.results||[]){
   if(await sha256(batch.manifest_json)!==batch.manifest_sha256)continue;
   let manifest:any;try{manifest=JSON.parse(batch.manifest_json);}catch{continue}
   if(manifest.schema!=="ewm-social-batch-v1"||manifest.batch_id!==batch.id||!Array.isArray(manifest.items))continue;
   const provider=await env.DB.prepare("SELECT item_id FROM social_provider_receipts WHERE batch_id=? LIMIT 20").bind(batch.id).all<any>();
   if(!provider.success)continue;
   const knownIds=new Set((provider.results||[]).map((p:any)=>p.item_id));
   for(const item of manifest.items.slice(0,10)){
    const time=Date.parse(item.publish_at);
    if(!Number.isFinite(time)||time>now||time<start||!platforms.has(item.platform)||
      knownIds.has(item.item_id))continue;
    const {item_sha256,action_key,...snapshot}=item;
    if(!/^[a-f0-9]{64}$/i.test(String(item_sha256||""))||!/^[a-f0-9]{64}$/i.test(String(action_key||""))||
       await sha256(JSON.stringify(snapshot))!==item_sha256||
       await sha256("ewm-social-action-v1:"+batch.id+":"+item.item_id+":"+item_sha256)!==action_key)continue;
    const [manual,work]=await Promise.all([
     env.EWM_MEDIA.head("social/manual-owner-reports/v1/"+action_key+".json"),
     env.EWM_MEDIA.head("social/work-schedule-receipts/v1/"+action_key+".json")
    ]);
    if(manual||["scheduled","published"].includes(String(work?.customMetadata?.outcome||"")))continue;
    const local=melbourneLocal(item.publish_at);
    if(knownMetricool.has(item.platform+"|"+local)||knownNative.has(local))continue;
    const reference=studioArtworkReference(item.asset_url,item.asset_sha256,item.media_type);
    const preview=reference?.ownerPreview?new URL(reference.ownerPreview,new URL(request.url).origin).toString():null;
    items.push({batch_id:batch.id,item_id:item.item_id,item_sha256,action_key,
     platform:item.platform,account_label:item.account_label,account_id:item.account_id,
     title:item.title||"Approved post",body:item.body,publish_at:item.publish_at,melbourne_time:local,
     asset_sha256:item.asset_sha256,media_type:item.media_type,owner_media_url:preview,
     alt_text:item.alt_text,hashtags:item.hashtags||[],
     status:"manual_confirmation_only_past_due",
     note:"Approved time has passed. Never schedule or publish a new post from this record. Confirm ONLY if you actually completed a manual action previously."});
   }
  }
  items.sort((a,b)=>String(a.publish_at).localeCompare(String(b.publish_at)));
  return json({ok:true,pending:items.slice(0,10),count:items.length,
   status:"owner_manual_report_only_not_a_scheduling_approval"});
 }catch{return json({error:"Could not verify recent approved items. No posting actions permitted."},503);}
};
