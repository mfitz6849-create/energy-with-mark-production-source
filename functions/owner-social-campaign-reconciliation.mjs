// Read-only comparison of the owner's approved calendar with provider-saved evidence.
// A planned Native item is not automatically a platform post or a confirmed schedule.
export function reconcileOwnerSocialCampaign(plan,metricool){
 const slots=Array.isArray(plan?.records)?plan.records:[];
 const saved=Array.isArray(metricool?.records)?metricool.records:[];
 const providerById=new Map(saved.map(p=>[p.id,p]));
 const rows=slots.map(item=>{
  const provider=item.route==="metricool"?providerById.get(item.metricool_post_id):null;
  const exact=Boolean(provider&&provider.state==="PENDING"&&provider.auto_publish===true&&
   provider.date_time===item.date+"T"+item.time+":00"&&
   provider.media_count>0&&provider.network==="facebook");
  const status=item.route==="native"?"native_unverified":
   exact?"metricool_pending_confirmed":"metricool_needs_recheck";
  return {...item,status,provider_network:exact?provider.network:null,
   published_verified:false,scheduled_verified:exact,
   note:status==="native_unverified"?
    "Owner calendar slot only. Direct-platform schedule/publication receipt not yet checked.":
    status==="metricool_pending_confirmed"?
     "Exact Metricool ID and Melbourne slot confirmed in connected planner. Publication not yet verified.":
     "Metricool ID, time, platform or media could not be matched to the saved planner evidence."};
 });
 return {
  rows,total:rows.length,metricool_scheduled:rows.filter(x=>x.status==="metricool_pending_confirmed").length,
  native_unverified:rows.filter(x=>x.status==="native_unverified").length,
  provider_mismatches:rows.filter(x=>x.status==="metricool_needs_recheck").length,
  reconciliation_source:"owner_supplied_schedule_vs_saved_connected_Metricool_readback",
  native_publication_verified:false,automatic_platform_actions:0
 };
}
