import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {melbourneDayBounds} from "./today-summary-policy.mjs";
import {summarizeCommissionRows} from "../../business-performance-policy.mjs";

const respond=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type Scalar={count:number|null};
type Totals={enquiries:number|null;active_opportunities:number|null};
type Pipeline={sent_proposal_versions:number|null;accepted_proposal_versions:number|null;completed_installation_versions:number|null};
type Commission={commission_status:string|null;commission_eligibility:string|null;commission_amount_aud:string|null};
const periodStart=(now:Date,daysAgo:number)=>{
 const day=melbourneDayBounds(now).day;
 const [year,month,date]=day.split("-").map(Number);
 // 03:00 UTC falls inside Melbourne's corresponding date even during DST.
 return melbourneDayBounds(new Date(Date.UTC(year,month-1,date-daysAgo,3))).start;
};
const sourceCheck="SELECT name FROM sqlite_master WHERE type='table' AND name IN ('enquiries','opportunities','activity_events')";
const pipelineSQL="SELECT COUNT(DISTINCT CASE WHEN event_type='proposal_lifecycle_recorded' AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.workflow')='proposal_lifecycle/v1' AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.action')='sent_confirmed' AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id'))>0 AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version'))>0  THEN json_array(enquiry_id,json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id'),json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version')) END) AS sent_proposal_versions, COUNT(DISTINCT CASE WHEN event_type='project_milestone_recorded' AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.workflow')='project_milestone/v1' AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.action')='customer_acceptance_recorded' AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id'))>0 AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version'))>0  THEN json_array(enquiry_id,json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id'),json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version')) END) AS accepted_proposal_versions, COUNT(DISTINCT CASE WHEN event_type='project_milestone_recorded' AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.workflow')='project_milestone/v1' AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.action')='installation_outcome_confirmed' AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id'))>0 AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version'))>0 AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.outcome')='completed' THEN json_array(enquiry_id,json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id'),json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version')) END) AS completed_installation_versions FROM activity_events WHERE event_type IN ('proposal_lifecycle_recorded','project_milestone_recorded')";
const commissionSQL="WITH eligible AS(\n SELECT enquiry_id,id,occurred_at, json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id') AS project_id, json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version') AS version,\n json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.commission_status') AS commission_status, json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.commission_eligibility') AS commission_eligibility,\n json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.commission_amount_aud') AS commission_amount_aud FROM activity_events\n WHERE event_type='project_milestone_recorded' AND json_valid(details_json)\n AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.workflow')='project_milestone/v1' AND json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.action')='commission_payment_reconciled'\n AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.opensolar_project_id'))>0 AND length(json_extract(CASE WHEN json_valid(details_json) THEN details_json ELSE '{}' END,'$.proposal_version'))>0\n), ranked AS (\n SELECT *, ROW_NUMBER() OVER(PARTITION BY enquiry_id,project_id,version ORDER BY datetime(occurred_at) DESC,id DESC) AS rn FROM eligible\n) SELECT commission_status,commission_eligibility,commission_amount_aud FROM ranked WHERE rn=1 LIMIT 1001";
const overviewSQL="SELECT\n (SELECT COUNT(*) FROM enquiries) AS enquiries,\n (SELECT COUNT(*) FROM opportunities o JOIN enquiries e\n ON e.id=(SELECT e2.id FROM enquiries e2 WHERE e2.opportunity_id=o.id ORDER BY e2.created_at DESC,e2.id DESC LIMIT 1)\n WHERE lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')\n AND lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')) AS active_opportunities";
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return respond({error:"Owner access required."},401);
 try{
  const source=await env.DB.prepare(sourceCheck).all<{name:string}>();
  const present=new Set((source.results??[]).map(x=>x.name));
  if(["enquiries","opportunities","activity_events"].some(x=>!present.has(x)))
   return respond({error:"Required business records are not available. No figures have been inferred."},503);
  const now=new Date();
  const finalEnd=melbourneDayBounds(now).end;
  const starts=[27,20,13,6].map(days=>periodStart(now,days));
  const ends=[starts[1],starts[2],starts[3],finalEnd];
  const weekCalls=starts.map((start,i)=>env.DB.prepare(
    "SELECT COUNT(*) AS count FROM enquiries WHERE datetime(created_at)>=datetime(?) AND datetime(created_at)<datetime(?)"
  ).bind(start,ends[i]).first<Scalar>());
  const [overview,pipeline,commission,...weeks]=await Promise.all([
   env.DB.prepare(overviewSQL).first<Totals>(),
   env.DB.prepare(pipelineSQL).first<Pipeline>(),
   env.DB.prepare(commissionSQL).all<Commission>(),
   ...weekCalls
  ]);
  if(!overview||!pipeline)return respond({error:"The current business records did not return complete counts."},503);
  const revenue=summarizeCommissionRows(commission.results??[],1000);
  const int=(n:number|null|undefined)=>n===null||n===undefined||!Number.isFinite(Number(n))?null:Number(n);
  return respond({
   source:"owner_authenticated_production_D1_read_only",
   observed_at:now.toISOString(),
   counting:"Recorded CRM evidence only. No customer contact, provider verification or financial transaction is performed.",
   range:{start:starts[0],end:finalEnd,basis:"Four consecutive Melbourne 7-day windows including today"},
   weekly_enquiries:starts.map((start,i)=>({start,end:ends[i],count:int(weeks[i]?.count)})),
   totals:{enquiries:int(overview.enquiries),active_opportunities:int(overview.active_opportunities)},
   pipeline:{
    proposal_versions_sent:int(pipeline.sent_proposal_versions),
    proposal_versions_accepted:int(pipeline.accepted_proposal_versions),
    proposal_versions_installation_completed:int(pipeline.completed_installation_versions)
   },
   commission:revenue,
   notes:[
    "These are saved enquiry and distinct active opportunity records, not independent customer totals.",
    "Proposal counts are distinct exact project/version records from all time; not a matched-period conversion rate.",
    "Installation outcomes are owner-entered source-referenced milestones, not live Class A confirmation.",
    "Commission status is owner-entered and not independently verified against bank or payment provider data.",
    "Four enquiry groups cover consecutive 7-day Melbourne calendar windows, newest including today."
   ]
  });
 }catch(error){
  console.error("Business performance report failed",error instanceof Error?error.message:"unknown");
  return respond({error:"Business performance data could not be verified. No figures were assumed."},503);
 }
};
