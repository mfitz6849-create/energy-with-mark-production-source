// On-demand bounded campaign review; never a background full-prospect rollup.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {initialPlan,checkPlan,effectiveCycle,localDay} from "../../campaign-directions.mjs";
import {campaignEngagementReport} from "../../outreach-engagement-report.mjs";
import {melbourneDayBounds} from "./today-summary-policy.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const respond=(d:unknown,s=200)=>Response.json(d,{status:s,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return respond({error:"Owner sign-in required."},401);
 const id=new URL(request.url).searchParams.get("campaign_id");
 if(!/^[a-f\d-]{36}$/i.test(String(id||"")))return respond({error:"Choose a campaign to review."},400);
 if(!env.DB)return respond({error:"Campaign results database unavailable."},503);
 try{
  const saved=await env.EWM_MEDIA?.get("owner/campaign-direction/v1/current.json");
  const plan=saved?await saved.json<any>():initialPlan();
  if(checkPlan(plan))throw Error("invalid_plan");
  const c=plan.campaigns.find((x:any)=>x.id===id);
  if(!c)return respond({error:"Campaign not found."},404);
  const currentCycle=effectiveCycle(c,localDay());
  const since=melbourneDayBounds(new Date(currentCycle.starts+"T12:00:00Z")).start;
  const sent=await env.DB.prepare(`SELECT COUNT(*) AS count,MAX(sent_at) AS last_sent
    FROM acquisition_outreach_deliveries WHERE campaign_id=? AND status='sent' AND datetime(sent_at)>=datetime(?)`)
   .bind(id,since).first<any>();
  const events=await env.DB.prepare(`SELECT event_type,COUNT(DISTINCT prospect_id) AS contacts
    FROM acquisition_events WHERE campaign_id=? AND datetime(occurred_at)>=datetime(?)
     AND event_type IN ('reply_received','declined','unsubscribed','consultation_booked','assessment_requested','customer_won','bounce','provider_blocked')
    GROUP BY event_type`).bind(id,since).all<any>();
  const metrics:Record<string,number>={sent:Number(sent?.count||0)};
  for(const row of events.results||[])metrics[String(row.event_type)]=Number(row.contacts||0);
  // Separate confirmed transport deferrals from permanent hard bounces.
  // Counts are by prospect and scoped to the same campaign cycle as sends.
  const delivery=await env.DB.prepare(`SELECT
    COUNT(DISTINCT CASE WHEN json_extract(details_json,'$.disposition')='temporary' THEN prospect_id END) AS temporary,
    COUNT(DISTINCT CASE WHEN json_extract(details_json,'$.disposition')='reputation_hold' THEN prospect_id END) AS reputation,
    COUNT(DISTINCT CASE WHEN json_extract(details_json,'$.disposition')='unclassified' THEN prospect_id END) AS unclassified
   FROM acquisition_events
   WHERE campaign_id=? AND datetime(occurred_at)>=datetime(?)
     AND event_type='provider_blocked' AND json_valid(details_json)=1`)
   .bind(id,since).first<any>();
  metrics.temporary_delivery_failures=Number(delivery?.temporary||0);
  metrics.reputation_delivery_holds=Number(delivery?.reputation||0);
  metrics.unclassified_delivery_issues=Number(delivery?.unclassified||0);
  let engagement:any={tracking_available:false};
  try{engagement=await campaignEngagementReport(env.DB,id,since);}
  catch{ /* historical campaigns remain viewable if tracking schema is unavailable */ }
  const replyCount=metrics.reply_received||0;
  const advice=c.sending==="not_authorised"?
   "Research-only campaign. Review the prepared organisations, councils/property-owner permissions and official grant timing. No external outreach has been authorised.":
   (metrics.sent===0?"No campaign sends are verified in this cycle. Check the provider and research handoffs before deciding on an increase.":
    replyCount>0?"Review which responses became real appointments or signed agreements before changing the audience or sending share.":
     "Messages have been recorded sent but no replies are classified for this campaign. Review quality and deliverability before continuing unchanged.");
  return respond({ok:true,campaign_id:id,cycle:currentCycle,metrics,engagement,
   latest_recorded_send:sent?.last_sent||null,observation:new Date().toISOString(),
   advice,source:"indexed_campaign_delivery_and_event_records",
   note:"Sent means an existing Lark delivery record marked sent; not proven inbox delivery. Unclassified replies and source gaps may exist. This review does not authorise sending."});
 }catch(error){
  console.error("Campaign review unavailable",error instanceof Error?error.name:"unknown");
  return respond({error:"Campaign results could not be checked; do not assume zero."},503);
 }
};