// Owner-only read-only Work publishing handoff for fully approved unscheduled posts.
// Neither this route nor its consumers publish, reschedule, modify or approve anything.
import {requireOwner,type Env} from "../../_auth";
import {sha256,evaluateSocialWorkOrderFreshness} from "../../social-content-policy.mjs";
import {verifySocialPostMedia,studioArtworkReference} from "../../studio-social-media-bridge.mjs";
import {loadPrivateSocialSchedule} from "../../private-social-schedule.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const ACCEPTED=["approved_pending_handoff","handoff_pending","reported_unverified"];
const PLATFORMS=["facebook","instagram","tiktok","youtube"];
const RESP={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(v:unknown,s=200)=>Response.json(v,{status:s,headers:RESP});
const local=(value:string)=>{
 const time=Date.parse(value);
 if(!Number.isFinite(time))return "";
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Australia/Melbourne",
  year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})
  .formatToParts(new Date(time)).map(p=>[p.type,p.value]));
 return parts.year+"-"+parts.month+"-"+parts.day+"T"+parts.hour+":"+parts.minute+":00";
};
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(new URL(request.url).hostname.toLowerCase()!=="energywithmark.com.au"||!(await requireOwner(request,env)))
  return json({error:"Owner sign-in is required."},401);
 if(!env.DB)return json({error:"The Production database is unavailable."},503);
 try{
  const privateSchedule=await loadPrivateSocialSchedule(env.EWM_MEDIA);
  if(!privateSchedule)return json({error:"Private historical social schedule evidence unavailable; no posting action is certified."},503);
  const {metricool:METRICOOL_SCHEDULED_SNAPSHOT,ownerPlan:OWNER_SOCIAL_CAMPAIGN_SCHEDULE}=privateSchedule;
  const scheduled=METRICOOL_SCHEDULED_SNAPSHOT.records.filter((x:any)=>x.state==="PENDING"&&x.auto_publish===true&&
   PLATFORMS.includes(x.network)&&Number.isInteger(x.id)&&x.media_count>0);
  const byMonth=new Map<string,number>();
  const exactSlots=new Set<string>();
  const titlesBySlot=new Map<string,string[]>();
  for(const p of scheduled){
   const month=String(p.date_time).slice(0,7),slot=p.network+"|"+String(p.date_time);
   byMonth.set(month,(byMonth.get(month)||0)+1);exactSlots.add(slot);
   const list=titlesBySlot.get(slot)||[];list.push(String(p.provider_caption_excerpt||""));titlesBySlot.set(slot,list);
  }
  // Owner confirmed 2 Nov 2026 that the November Free calendar is full.
  // The saved connected-provider snapshot also contains 20 future November placements.
  // Never carry this owner override into another calendar month.
  const limit=20,overrideMonth="2026-11";
  const result=await env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256,approved_at FROM social_batches WHERE status IN ('approved_pending_handoff','handoff_pending','reported_unverified') ORDER BY approved_at DESC LIMIT 40").all<any>();
  if(!result.success)return json({error:"Approved post records could not be checked."},503);
  const ready:any[]=[],held:any[]=[],identity=new Set<string>(),duplicateSlots=new Set<string>();
  const now=Date.now();
  for(const batch of result.results||[]){
   try{
    const digest=String(batch.manifest_sha256||"").toLowerCase();
    if(!/^[a-f0-9]{64}$/.test(digest)||await sha256(batch.manifest_json)!==digest)throw Error("Approval fingerprint changed.");
    const manifest=JSON.parse(batch.manifest_json);
    if(!manifest||manifest.schema!=="ewm-social-batch-v1"||!Array.isArray(manifest.items)||
      manifest.items.length<1||manifest.items.length>10||manifest.batch_id!==batch.id)
      throw Error("Approved record is incomplete.");
    const freshness=evaluateSocialWorkOrderFreshness(manifest);
    if(!freshness.ready)throw Error(freshness.reasons.join(" ").slice(0,400));
    // An already submitted provider receipt is not verified publication, but it
    // is enough to suspend fresh scheduling of this immutable batch until reconciled.
    const receipts=await env.DB.prepare("SELECT item_id FROM social_provider_receipts WHERE batch_id=? LIMIT 40").bind(batch.id).all<{item_id:string}>();
    if(!receipts.success)throw Error("Earlier provider reports could not be checked.");
    const alreadyRecorded=new Set((receipts.results||[]).map(r=>r.item_id));
    const checked:any[]=[];
    for(const item of manifest.items){
     const {item_sha256,action_key,...snapshot}=item;
     // A provider receipt belongs to the exact item, not the whole batch.
     // Never re-schedule an item already reported or returned by Work.
     if(alreadyRecorded.has(item.item_id))continue;
     if(env.EWM_MEDIA&&/^[a-f0-9]{64}$/.test(String(action_key||""))){
      const workReceipt=await env.EWM_MEDIA.head("social/work-schedule-receipts/v1/"+action_key+".json");
      if(["scheduled","published"].includes(String(workReceipt?.customMetadata?.outcome||"")))continue;
       // The owner-reported manual result suspends repeat scheduling until provider reconciliation.
       if(await env.EWM_MEDIA.head("social/manual-owner-reports/v1/"+action_key+".json"))continue;
     }
     if(!/^[a-f0-9]{64}$/.test(String(item_sha256||""))||
       await sha256(JSON.stringify(snapshot))!==item_sha256 ||
       action_key!==await sha256("ewm-social-action-v1:"+manifest.batch_id+":"+item.item_id+":"+item_sha256))
      throw Error("An approved item changed.");
     if(!PLATFORMS.includes(item.platform)||!item.asset_url||
       !/^[a-f0-9]{64}$/.test(String(item.asset_sha256||""))||!item.account_id||
       !item.body||!item.publish_at)throw Error("Approved destination or media information is missing.");
     const when=local(item.publish_at);if(!when||Date.parse(item.publish_at)<now+20*60000)
      throw Error("The approved publishing time is too close or has passed.");
     const slot=item.platform+"|"+when;
     const nativePossible=(OWNER_SOCIAL_CAMPAIGN_SCHEDULE.records||[]).some((x:any)=>
      x.route==="native"&&x.date+"T"+x.time+":00"===when);
     // Native campaign slots have unknown destination networks. Never send a
     // duplicate when the date/time conflicts with an owner-supplied native plan.
     if(exactSlots.has(slot)||nativePossible||duplicateSlots.has(slot)||identity.has(action_key))
      throw Error("Already planned or potentially scheduled at this time. Verify the live platform before acting.");
     await verifySocialPostMedia(env,item.asset_url,item.asset_sha256,item.media_type);
     const media=studioArtworkReference(item.asset_url,item.asset_sha256,item.media_type);
     const preview=media?.ownerPreview?new URL(media.ownerPreview,new URL(request.url).origin).toString():item.asset_url;
     const month=when.slice(0,7),count=byMonth.get(month)||0;
     const full=month===overrideMonth||count>=limit;
     checked.push({batch_id:batch.id,manifest_sha256:digest,approved_at:batch.approved_at,
      platform:item.platform,account_label:item.account_label,account_id:item.account_id,
      publish_at:item.publish_at,melbourne_time:when,media_type:item.media_type,
      asset_url:item.asset_url,owner_media_url:preview,asset_sha256:item.asset_sha256,
      item_id:item.item_id,item_sha256,action_key,title:item.title||"",body:item.body,
      text_sha256:item.text_sha256,hashtags:item.hashtags||[],cta_url:item.cta_url,youtube_made_for_kids:item.youtube_made_for_kids,
      alt_text:item.alt_text,rights_basis:item.rights_basis,rights_evidence:item.rights_evidence,
      research:item.research,caveats:item.caveats,
      route:full?"direct_chrome_work":"metricool_capacity_check_first",
      route_reason:full?(month===overrideMonth?
       "November 2026 allocation is full by owner confirmation and 20 saved Metricool placements.":
       "Saved Metricool calendar contains "+count+" placements for "+month+"."):
       "Metricool remaining capacity has not been verified live for "+month+".",
      status:"approved_not_scheduled_by_this_system"});
    }
    if(!checked.length)continue;
    for(const item of checked){ready.push(item);identity.add(item.action_key);duplicateSlots.add(item.platform+"|"+item.melbourne_time);}
   }catch(err){held.push({batch_id:batch.id,reason:String(err instanceof Error?err.message:err).slice(0,420)});}
  }
  const chrome=ready.filter(x=>x.route==="direct_chrome_work"),metricool=ready.filter(x=>x.route!=="direct_chrome_work");
  return json({schema:"ewm-work-publishing-ready-v1",generated_at:new Date().toISOString(),
   timezone:"Australia/Melbourne",metricool_monthly_limit:limit,
   november_2026:{owner_reported_full:true,confirmed_scheduled_count:byMonth.get("2026-11")||0,
    evidence_observed_at:METRICOOL_SCHEDULED_SNAPSHOT.observed_at,meaning:"reserved schedule placements, not confirmed published count"},
   month_scheduled_counts:Object.fromEntries(byMonth),work_ready:chrome.length>0,
   work_ready_count:chrome.length,metricool_first_count:metricool.length,
   ready:chrome,metricool_first:metricool,held,source_batches_scanned:result.results?.length||0,
   note:"Read-only preparation. No provider execution or automatic transfer to Work has occurred."});
 }catch{return json({error:"Could not verify the approved posting handoff. No posts or schedules were changed."},503);}
};