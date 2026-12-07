// Sector-specific authority. Sample emails remain owner approved.
// The legacy max_new_drafts field is retained for Production D1 compatibility,
// but it is NOT a cumulative draft-creation limit. Daily automatic preparation,
// expiration, suppression and actual sending safeguards remain active.
export const EWM_CAMPAIGN_AUTO_LIMITS=Object.freeze({
 min_samples:1,max_samples:10,max_new_drafts:120,max_daily_drafts:20,duration_days:30,
 template_version:"ewm-five-questions-v1",source_type:"public_business_source"
});
export function approvedCampaignScope(samples,now=new Date()){
 if(!Array.isArray(samples)||samples.length<EWM_CAMPAIGN_AUTO_LIMITS.min_samples||
 samples.length>EWM_CAMPAIGN_AUTO_LIMITS.max_samples)
  return {ok:false,reason:"Review at least one and no more than ten full messages."};
 const first=samples[0];
 if(!first||!first.campaign_id||!first.campaign_objective||!first.campaign_cta||
 !first.sector||first.channel!=="email"||first.campaign_status!=="active")
  return {ok:false,reason:"The active email campaign must have a defined offer and audience."};
 const emails=new Set(),ids=new Set();
 for(const d of samples){
  if(d.campaign_id!==first.campaign_id||d.sector!==first.sector||d.campaign_objective!==first.campaign_objective||
   d.campaign_cta!==first.campaign_cta||d.channel!=="email"||
   !(d.status==="held"||(d.status==="review_ready"&&d.previous_explicit_owner_approval===true))||
   d.source_type!=="public_business_source"||d.follow_up_number>0||
   !/^[0-9a-f]{64}$/i.test(String(d.body_sha256||""))||!d.contact_email)
   return {ok:false,reason:"Every example must be an unchanged first email for the same audience and offer."};
  const em=String(d.contact_email).toLowerCase();
  if(ids.has(d.id)||emails.has(em))return {ok:false,reason:"Duplicate sample messages must be removed."};
  ids.add(d.id);emails.add(em);
 }
 const until=new Date(now.getTime()+EWM_CAMPAIGN_AUTO_LIMITS.duration_days*86400000).toISOString();
 return {ok:true,sector:first.sector,campaign_id:first.campaign_id,objective:first.campaign_objective,
  cta_url:first.campaign_cta,template_version:EWM_CAMPAIGN_AUTO_LIMITS.template_version,
  max_daily_drafts:EWM_CAMPAIGN_AUTO_LIMITS.max_daily_drafts,max_new_drafts:EWM_CAMPAIGN_AUTO_LIMITS.max_new_drafts,
  approved_at:now.toISOString(),expires_at:until,sample_ids:samples.map(s=>s.id)};
}
export function policyPermitsProspect(policy,prospect,campaign,now=new Date()){
 return Boolean(policy?.status==="active"&&policy?.sector===prospect?.sector&&
 policy?.source_restriction==="public_business_source"&&prospect?.source_type==="public_business_source"&&
 policy?.template_version===EWM_CAMPAIGN_AUTO_LIMITS.template_version&&
 policy?.campaign_id===campaign?.id&&campaign?.status==="active"&&campaign?.channel==="email"&&
 policy?.objective===campaign?.objective&&policy?.cta_url===campaign?.cta_url&&
 Date.parse(policy.approved_at)<=now.getTime()&&Date.parse(policy.expires_at)>now.getTime());
}
