import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
import {requireOwner,type Env} from "../../_auth";
import {loadPrivateSocialSchedule} from "../../private-social-schedule.mjs";
import {reconcileOwnerSocialCampaign} from "../../owner-social-campaign-reconciliation.mjs";
// Read-only owner dashboard of individually verified historical publication
// receipts. A prior receipt is not a live provider poll or a publishing action.
const response=(value:unknown,status=200)=>Response.json(value,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"
}});
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(new URL(request.url).hostname!=="energywithmark.com.au"||!(await requireOwner(request,env)))
  return response({error:"Owner access required."},401);
 const privateSchedule=await loadPrivateSocialSchedule(env.EWM_MEDIA);
 if(!privateSchedule)return response({error:"Private historical social schedule evidence unavailable."},503);
 const {metricool:METRICOOL_SCHEDULED_SNAPSHOT,ownerPlan:OWNER_SOCIAL_CAMPAIGN_SCHEDULE,publishingEvidence:SOCIAL_PUBLISHING_EVIDENCE}=privateSchedule;
 const records=SOCIAL_PUBLISHING_EVIDENCE
  .filter(p=>p.status==="provider_confirmed_published"&&p.exact_post_only&&
    /^https:\/\/facebook\.com\/reel\/[0-9]+$/.test(p.public_url)&&
    /^[a-f0-9]{64}$/.test(p.original_media_sha256))
  .map(p=>({
   id:p.id,source_id:p.source_id,title:p.title,
   platform:p.network,format:p.format,
   public_url:p.public_url,confirmed_date:p.confirmed_date,
   scheduled_for:p.scheduled_for,status:"published",
   provider_evidence:p.provider_evidence,
   owner_playback_evidence:p.owner_playback_evidence,
   provider_post_id:p.provider_post_id,
   public_post_id:p.external_publication_id,
   visual_exception:p.known_visual_exception
  }));
 const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
 if(!policy)return response({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
 const {STUDIO_PLATFORM_CAPTION_BUNDLES}=policy;
 const captions=new Map((STUDIO_PLATFORM_CAPTION_BUNDLES as any[]).map(x=>[x.source_id,x]));
 const scheduled=METRICOOL_SCHEDULED_SNAPSHOT.records.filter(x=>
  x.state==="PENDING"&&x.auto_publish===true&&x.media_count>0&&
  ["facebook","instagram","tiktok","youtube"].includes(x.network)&&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(x.date_time)&&
  Number.isInteger(x.id)&&/^-?\d+$/.test(x.planner_uuid)
 ).map(x=>{
  const catalog:any=x.source_id?captions.get(x.source_id):null;
  const catalogLinked=Boolean(catalog?.posts?.[x.network]);
  return {
   source_id:catalogLinked?x.source_id:null,
   title:catalogLinked?catalog.title:String(x.provider_caption_excerpt||"Scheduled post").slice(0,110),
   platform:x.network,metricool_post_id:x.id,
   scheduled_local:x.date_time,timezone:"Australia/Melbourne",
   provider_state:"PENDING",auto_publish_requested:true,
   source_association:catalogLinked?"matched_internal_catalog":"provider_only_unlinked_source",
   planner_url:"https://app.metricool.com/planner/calendar?blogId="+encodeURIComponent(String(METRICOOL_SCHEDULED_SNAPSHOT.brand_id))+"&openWithPostUuid="+encodeURIComponent(String(x.planner_uuid)),
   publication_verified:false
  };
 });
 const scheduledByPlatform=Object.fromEntries(
  ["facebook","instagram","tiktok","youtube"].map(platform=>
   [platform,scheduled.filter(x=>x.platform===platform).length])
 );
 const unlinkedProviderSchedules=scheduled.filter(x=>x.source_association==="provider_only_unlinked_source").length;
 const ownerPlan=reconcileOwnerSocialCampaign(OWNER_SOCIAL_CAMPAIGN_SCHEDULE,METRICOOL_SCHEDULED_SNAPSHOT);
 return response({
  owner_campaign_plan:ownerPlan,
  owner_campaign_timezone:OWNER_SOCIAL_CAMPAIGN_SCHEDULE.timezone,
  observed_from:"saved_provider_and_owner_evidence",
  scheduled_provider_count:scheduled.length,
  scheduled_by_platform:scheduledByPlatform,
  scheduled_provider_only_unlinked_count:unlinkedProviderSchedules,
  scheduled_provider_records:scheduled,
  scheduled_last_verified_at:METRICOOL_SCHEDULED_SNAPSHOT.observed_at,
  scheduled_evidence_source:"connected_Metricool_planner_readback_not_live_poll",
  latest_proof_date:records.map(x=>x.confirmed_date).sort().at(-1)||null,
  verified_published_count:records.length,
  records,
  live_provider_check:false,
  metrics_verified:false,
  automatic_posting_authorised:false,
  reminder:"One-click owner approval is publication permission. Metricool PENDING means scheduled, not yet published. Each post needs a later independent provider publication readback."
 });
};
