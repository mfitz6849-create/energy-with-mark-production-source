// Read-only, owner-authenticated, lightweight comparable business metrics.
// No email, social posting, approvals, CRM changes or external-provider claims.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {overviewPeriods,safeCount,pair} from "../../business-overview-period.mjs";
import {exactSentFolderMatch} from "../../business-overview-email-evidence.mjs";
import {loadSocialReceiptReconciliation} from "../../social-receipt-reconciliation.mjs";
type Metrics={current:number|null;previous:number|null;note?:string};
type MetricResult=Record<string,Metrics>&{__source?:"verified"|"partial"};
type Section={source:"verified"|"unavailable"|"partial";observed_at:string;metrics:Record<string,Metrics>;note:string};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const metric=(current:number|null=null,previous:number|null=null,note?:string):Metrics=>({current,previous,...(note?{note}:{})});
const blank=(keys:string[],stamp:string,note:string):Section=>({source:"unavailable",observed_at:stamp,
 metrics:Object.fromEntries(keys.map(key=>[key,metric()])),note});
const asPair=(row:any,c:string,p:string)=>pair(row,c,p);
type E=Env&{DB:D1Database;EWM_MEDIA?:R2Bucket};
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return reply({error:"Owner sign-in is required."},401);
 const mode=new URL(request.url).searchParams.get("period")||"week";
 if(mode!=="week"&&mode!=="month")return reply({error:"Choose a weekly or monthly comparison."},400);
 const period=overviewPeriods(new Date(),mode),stamp=period.observed_at;
 if(!env.DB)return reply({error:"The CRM database is unavailable; no figures were assumed."},503);
 const params=[period.current.start,period.current.end,period.previous.start,period.previous.end];
 const band="(SELECT unixepoch(?) AS cs,unixepoch(?) AS ce,unixepoch(?) AS ps,unixepoch(?) AS pe)";
 const inside=(col:string,b:string)=>`unixepoch(${col})>=p.${b==="current"?"cs":"ps"} AND unixepoch(${col})<p.${b==="current"?"ce":"pe"}`;
 const range=(col:string)=>`unixepoch(${col})>=p.ps AND unixepoch(${col})<p.ce`;
 const count=(col:string,which:string,extra="1=1")=>`COUNT(CASE WHEN ${inside(col,which)} AND (${extra}) THEN 1 END)`;
 const distinct=(key:string,col:string,which:string,extra="1=1")=>
  `COUNT(DISTINCT CASE WHEN ${inside(col,which)} AND (${extra}) THEN ${key} END)`;
 const sections:Record<string,Section>={};
 let success=0;
 const query=async(sql:string)=>{
  const row=await env.DB.prepare(sql).bind(...params).first<any>();
  if(!row)throw Error("No verified source row");
  return row;
 };
 const attempt=async(name:string,keys:string[],label:string,producer:()=>Promise<MetricResult>)=>{
  try{
   const produced=await producer(),source=produced.__source||"verified";
   const metrics={...produced};delete (metrics as any).__source;
   sections[name]={source,observed_at:stamp,metrics,note:label};
   if(source==="verified")success++;
  }catch(error){
   console.error("Business overview source failed:",name,error instanceof Error?error.name:"source");
   sections[name]=blank(keys,stamp,"This part of the business could not be checked. Previous figures are not assumed.");
  }
 };
 await attempt("prospects",["found","contact_basis_now","emails_sent","provider_accepted","sent_folder_confirmed",
  "accepted_not_in_sent_folder","replies_unclassified","positive_replies",
  "negative_replies","unsubscribes","positive_outcomes"],"Unique prospect records and matched delivery/event evidence. Contact basis is not a guarantee of lawful send-ready status.",async()=>{
  const prospects=await query(`WITH p AS ${band} SELECT
    ${count("a.created_at","current")} AS found_current,
    ${count("a.created_at","previous")} AS found_previous,
    COUNT(CASE WHEN a.contact_suppressed=0 AND a.status<>'disqualified' AND a.contact_email IS NOT NULL
     AND trim(a.contact_email)<>'' AND a.contact_basis<>'none' THEN 1 END) AS basis_now
    FROM acquisition_prospects a CROSS JOIN p`);
  const deliveries=await query(`WITH p AS ${band} SELECT
    ${count("d.sent_at","current","d.status='sent'")} AS sent_current,
    ${count("d.sent_at","previous","d.status='sent'")} AS sent_previous
    FROM acquisition_outreach_deliveries d CROSS JOIN p WHERE d.status='sent' AND ${range("d.sent_at")}`);
  const sentRowsResult=await env.DB.prepare(`WITH p AS ${band} SELECT d.id,d.sent_at,d.provider_message_id,
    draft.subject AS expected_subject,prospect.contact_email,
    m.message_id,m.folder_id,m.subject AS sent_subject,m.to_json
    FROM acquisition_outreach_deliveries d
    JOIN acquisition_outreach_drafts draft ON draft.id=d.draft_id
    JOIN acquisition_prospects prospect ON prospect.id=d.prospect_id
    LEFT JOIN lark_mail_messages m ON m.message_id=d.provider_message_id AND m.folder_id='SENT'
    CROSS JOIN p WHERE d.status='sent' AND ${range("d.sent_at")}`).bind(...params).all<any>();
  const acceptedRows=sentRowsResult.results||[];
  const sentFolderCounts={current:0,previous:0};
  for(const row of acceptedRows){
   if(!exactSentFolderMatch(row))continue;
   const at=Date.parse(row.sent_at);
   if(!Number.isFinite(at))continue;
   if(at>=Date.parse(period.current.start)&&at<Date.parse(period.current.end))sentFolderCounts.current++;
   else if(at>=Date.parse(period.previous.start)&&at<Date.parse(period.previous.end))sentFolderCounts.previous++;
  }
  const acceptedCurrent=safeCount(deliveries.sent_current),acceptedPrevious=safeCount(deliveries.sent_previous);
  const events=await query(`WITH p AS ${band} SELECT
    ${distinct("e.prospect_id","e.occurred_at","current","e.event_type='reply_received'")} AS replies_current,
    ${distinct("e.prospect_id","e.occurred_at","previous","e.event_type='reply_received'")} AS replies_previous,
    ${distinct("e.prospect_id","e.occurred_at","current","e.event_type='declined'")} AS negative_current,
    ${distinct("e.prospect_id","e.occurred_at","previous","e.event_type='declined'")} AS negative_previous,
    ${distinct("e.prospect_id","e.occurred_at","current","e.event_type='unsubscribed'")} AS unsub_current,
    ${distinct("e.prospect_id","e.occurred_at","previous","e.event_type='unsubscribed'")} AS unsub_previous,
    ${distinct("e.prospect_id","e.occurred_at","current","e.event_type IN ('consultation_booked','assessment_requested','customer_won')")} AS positive_current,
    ${distinct("e.prospect_id","e.occurred_at","previous","e.event_type IN ('consultation_booked','assessment_requested','customer_won')")} AS positive_previous
    FROM acquisition_events e CROSS JOIN p WHERE ${range("e.occurred_at")}`);
  return {found:asPair(prospects,"found_current","found_previous"),
   contact_basis_now:metric(safeCount(prospects.basis_now),null,"Current snapshot: public email and recorded contact basis; not independently send-ready."),
   // Keep the legacy key for existing internal readers. It means the Lark send
   // endpoint accepted the message, not that the recipient received or read it.
   emails_sent:{...asPair(deliveries,"sent_current","sent_previous"),
    note:"Legacy compatibility count: accepted by Lark, not confirmed delivered or read."},
   provider_accepted:{...asPair(deliveries,"sent_current","sent_previous"),
    note:"Lark accepted the send request. This is not proof the recipient received or read the message."},
   sent_folder_confirmed:metric(sentFolderCounts.current,sentFolderCounts.previous,
    "Exact provider message ID, recipient and subject match in the synced Lark Sent folder; this is not a delivery or read receipt."),
   accepted_not_in_sent_folder:metric(
    acceptedCurrent===null?null:Math.max(0,acceptedCurrent-sentFolderCounts.current),
    acceptedPrevious===null?null:Math.max(0,acceptedPrevious-sentFolderCounts.previous),
    "Lark accepted the send request, but the exact message is not yet matched in the synced Sent folder; sync may be pending."),
   replies_unclassified:asPair(events,"replies_current","replies_previous"),
   positive_replies:metric(null,null,"Reply sentiment is not reliably classified; booking and assessment outcomes are reported separately."),
   negative_replies:asPair(events,"negative_current","negative_previous"),
   unsubscribes:asPair(events,"unsub_current","unsub_previous"),
   positive_outcomes:asPair(events,"positive_current","positive_previous")};
 });
 await attempt("social_production",["images","videos","approved","scheduled_verified","published_verified",
  "raw_receipt_records","unique_scheduled_posts","schedules_awaiting_provider_readback",
  "provider_ids_verified","owner_reported_ids_unverified","provider_ids_not_supplied",
  "published_reports_unverified","views","engagement"],"Period activity is shown for content creation and approval. Receipt totals are current snapshots from the same private Work-receipt/provider-readback source as Social Work and Business Manager. A schedule check is not an ID check or a publication.",async()=>{
  const content=await query(`WITH p AS ${band} SELECT
    ${distinct("json_extract(i.item_json,'$.asset_sha256')","b.created_at","current","json_valid(i.item_json) AND json_extract(i.item_json,'$.media_type')='image' AND b.status<>'held' AND b.status<>'cancelled'")} AS images_current,
    ${distinct("json_extract(i.item_json,'$.asset_sha256')","b.created_at","previous","json_valid(i.item_json) AND json_extract(i.item_json,'$.media_type')='image' AND b.status<>'held' AND b.status<>'cancelled'")} AS images_previous,
    ${distinct("json_extract(i.item_json,'$.asset_sha256')","b.created_at","current","json_valid(i.item_json) AND json_extract(i.item_json,'$.media_type')='video' AND b.status<>'held' AND b.status<>'cancelled'")} AS videos_current,
    ${distinct("json_extract(i.item_json,'$.asset_sha256')","b.created_at","previous","json_valid(i.item_json) AND json_extract(i.item_json,'$.media_type')='video' AND b.status<>'held' AND b.status<>'cancelled'")} AS videos_previous,
    ${count("b.approved_at","current","b.approved_by IS NOT NULL")} AS approved_current,
    ${count("b.approved_at","previous","b.approved_by IS NOT NULL")} AS approved_previous
   FROM social_batches b JOIN social_batch_items i ON i.batch_id=b.id CROSS JOIN p
   WHERE ${range("b.created_at")} OR ${range("b.approved_at")}`);
  let reconciliation:any=null;
  try{reconciliation=await loadSocialReceiptReconciliation(env.DB,env.EWM_MEDIA,{batchLimit:50});}
  catch{/* Never display an unreadable receipt source as zero. */}
  const s=reconciliation?.summary,known=s?.verified===true;
  const state=(key:string,note:string)=>metric(known?safeCount(s[key]):null,null,note);
  return {__source:known?"verified":"partial",
   images:asPair(content,"images_current","images_previous"),
   videos:asPair(content,"videos_current","videos_previous"),
   approved:asPair(content,"approved_current","approved_previous"),
   raw_receipt_records:state("raw_receipt_records","Current stored Work receipt rows; repeated uploads are deduplicated by approved action key."),
   unique_scheduled_posts:state("unique_scheduled_posts","Unique approved platform items, keyed by the immutable batch and item IDs."),
   scheduled_verified:state("provider_confirmed_schedules","Exact schedule matches checked in the provider view or verified provider records."),
   schedules_awaiting_provider_readback:state("schedules_awaiting_provider_readback","Scheduled reports with no matching provider readback yet."),
   provider_ids_verified:state("provider_ids_verified","Stable post identifiers checked against provider evidence."),
   owner_reported_ids_unverified:state("owner_reported_ids_unverified","IDs supplied in a Work receipt but not independently matched to the provider."),
   provider_ids_not_supplied:state("provider_ids_not_supplied","Scheduled records with no supplied or verified provider ID."),
   published_verified:state("publications_confirmed","Only actual publication confirmed by provider evidence."),
   published_reports_unverified:state("published_reports_unverified","Work-reported publication with no provider confirmation."),
   views:metric(null,null,"No complete platform view or reach connection is currently verified."),
   engagement:metric(null,null,"No complete platform engagement connection is currently verified.")};
 });
 await attempt("customers",["enquiries","active_opportunities","appointments","qualified","paused_customers","closed_customers","reopened_customers"],"Genuine CRM enquiries; synthetic audit test references excluded. Paused/closed are current saved relationship states; reopened counts actual owner decisions, not completed sales.",async()=>{
  const row=await query(`WITH p AS ${band} SELECT
   ${count("e.created_at","current")} AS enquiries_current,
   ${count("e.created_at","previous")} AS enquiries_previous
   FROM enquiries e CROSS JOIN p WHERE ${range("e.created_at")} AND e.reference NOT LIKE 'EWM-AUDIT-TEST-%'`);
  let lifecycle:any=null,reopened:any=null;
  try{
   lifecycle=await query(`WITH p AS ${band}
    SELECT
     COUNT(CASE WHEN json_extract(e.details_json,'$.status')='follow_up_later' THEN 1 END) AS paused_count,
     COUNT(CASE WHEN json_extract(e.details_json,'$.status') IN ('closed','do_not_contact') THEN 1 END) AS closed_count
    FROM customers c CROSS JOIN p
    LEFT JOIN customer_relationship_events e ON e.id=(
      SELECT x.id FROM customer_relationship_events x
      WHERE x.customer_id=c.id AND x.event_type='customer_updated'
       AND json_extract(x.details_json,'$.record_kind')='customer_lifecycle'
      ORDER BY x.occurred_at DESC,x.rowid DESC LIMIT 1)`);
   reopened=await query(`WITH p AS ${band}
    SELECT
     COUNT(DISTINCT CASE WHEN ${inside("e.occurred_at","current")} THEN e.customer_id END) AS reopened_current,
     COUNT(DISTINCT CASE WHEN ${inside("e.occurred_at","previous")} THEN e.customer_id END) AS reopened_previous
    FROM customer_relationship_events e CROSS JOIN p
    WHERE e.event_type='customer_updated'
     AND json_extract(e.details_json,'$.record_kind')='customer_lifecycle'
     AND json_extract(e.details_json,'$.status')='active'
     AND json_extract(e.details_json,'$.reason')='reopened'
     AND ${range("e.occurred_at")}`);
  }catch{/* Keep genuine enquiry figures available if lifecycle reporting is not yet readable. */}
  return {enquiries:asPair(row,"enquiries_current","enquiries_previous"),
   active_opportunities:metric(null,null,"Current active opportunities are reported from the existing CRM performance source."),
   appointments:metric(null,null,"Appointment outcomes are not yet reconciled across provider calendars and CRM."),
   qualified:metric(null,null,"Qualified opportunities are not yet consistently classified."),
   paused_customers:metric(lifecycle?safeCount(lifecycle.paused_count):null,null,"Current customers with a saved future follow-up; not a weekly count."),
   closed_customers:metric(lifecycle?safeCount(lifecycle.closed_count):null,null,"Current closed or do-not-contact relationships; records are preserved."),
   reopened_customers:reopened?asPair(reopened,"reopened_current","reopened_previous"):
    metric(null,null,"Reopened customer decisions were not verified.")};
 });
 await attempt("assessments_proposals",["assessments_prepared","proposals_prepared","proposals_sent",
  "proposals_accepted"],"Actual saved assessment and proposal documents. Sent/accepted milestones come from the separate evidence-based CRM performance source.",async()=>{
  const assess=await query(`WITH p AS ${band} SELECT
   ${count("a.created_at","current")} AS current_count,
   ${count("a.created_at","previous")} AS previous_count
   FROM assessment_reports a CROSS JOIN p WHERE ${range("a.created_at")}`);
  const proposals=await query(`WITH p AS ${band} SELECT
   ${count("d.created_at","current")} AS current_count,
   ${count("d.created_at","previous")} AS previous_count
   FROM proposal_documents d CROSS JOIN p WHERE ${range("d.created_at")}`);
  return {assessments_prepared:asPair(assess,"current_count","previous_count"),
   proposals_prepared:asPair(proposals,"current_count","previous_count"),
   proposals_sent:metric(null,null,"Period-specific sent milestones are not available here without a reliable event-based report."),
   proposals_accepted:metric(null,null,"Period-specific accepted milestones are not available here without a reliable event-based report.")};
 });
 // External source results cannot be silently counted as zero.
 sections.installations=blank(["completed","pending","reviews","referrals"],stamp,
  "Installation milestones, reviews and referrals need reliable period-linked records. Historic owner-recorded milestones appear separately.");
 sections.website=blank(["visitors","search_impressions","search_clicks","enquiries"],stamp,
  "Website analytics and search performance are not yet consolidated into verified CRM data.");
 sections.income=blank(["expected","received","outstanding"],stamp,
  "Commission records are owner-reported, not independently verified as bank receipts. Existing historical figures appear separately.");
 return reply({ok:true,schema:"ewm-owner-business-overview-v1",period,sections,
  observed_at:stamp,verified_sections:success,total_sections:7,
  source:"private_production_crm_read_only",
  notes:["Zero means the source was successfully checked and no matching records were found.",
   "Not verified means the source is missing, unavailable or cannot support the requested conclusion.",
   "Current comparisons use matching elapsed time; they do not compare a partial week or month to a complete previous period.",
   "Prepared files are not sent, scheduled or published work. Provider reports are not proof until confirmed."]});
};

