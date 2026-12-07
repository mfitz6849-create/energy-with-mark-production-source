import { withApprovedEmailSignature } from "../../../functions/owner-signature.mjs";
import {inspectLarkImapRecipient,submitLarkSmtp} from "./lark-smtp-imap.mjs";
import {acceptedOutreachIdentity} from "./acquisition-acceptance-identity.mjs";
import { evaluateOutreachEligibility, normalizeEmail, normalizePublicUrl } from "../../../functions/acquisition-policy.mjs";
import {warmupSendLimit} from "../../../functions/outreach-warmup-policy.mjs";
import {melbourneDayStartUtc} from "../../../functions/melbourne-send-day.mjs";
import {readCampaignSendPlan,campaignSendShare,campaignAttemptCap} from "./campaign-send-authority.js";
import {campaignMessage} from "../../../functions/campaign-message.mjs";
import {GAME_ON_CAMPAIGN_ID} from "../../../functions/campaign-directions.mjs";
import {newTrackingToken,hashTrackingToken,buildTrackedMime,subjectStyle,ctaVariant} from "../../../functions/outreach-engagement.mjs";
const MAILBOX="mark@energywithmark.com.au", SEND_SCOPE="mail:user_mailbox.message:send";
const REQUIRED_TABLES=["acquisition_campaigns","acquisition_prospects","acquisition_outreach_drafts","acquisition_outreach_deliveries","acquisition_events"];
const result=(extra={})=>({attempted:0,accepted_by_lark:0,held:0,deferred:0,uncertain:0,...extra});
// Mailbox-history freshness is a GLOBAL sender safeguard, not an additional
// research requirement for each already-qualified recipient.
export function larkHistoryCurrent(connection,now=new Date()){
 const last=Date.parse(String(connection?.last_synced_at||""));
 return Number.isFinite(last)&&last<=now.getTime()+60000&&
  now.getTime()-last<=24*60*60*1000;
}
export function inAcquisitionSendWindow(value){
 const date=value instanceof Date?value:new Date(value);if(!Number.isFinite(date.getTime()))return false;
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date).map(x=>[x.type,x.value]));
 const h=Number(p.hour),m=Number(p.minute);return !["Sat","Sun"].includes(p.weekday)&&h>=9&&(h<17||(h===17&&m===0));
}
// A verified source recorded for today's Melbourne calendar date is stored
// by validateProspect as UTC midnight. Before 11am AEDT that UTC instant
// appears to be "in the future", despite the already-accepted local date.
// Permit ONLY an exact date-only UTC-midnight value for the CURRENT Melbourne
// day, while continuing to reject all actual future timestamps and stale data.
export function sourceCheckedWithinWindow(value,now=new Date()){
 const checked=Date.parse(value);
 if(!Number.isFinite(checked))return false;
 if(checked<=now.getTime())return now.getTime()-checked<=90*86400000;
 const day=new Date(checked).toISOString().slice(0,10);
 if(checked!==Date.parse(day+"T00:00:00.000Z"))return false;
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
  timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(now).map(x=>[x.type,x.value]));
 return day===p.year+"-"+p.month+"-"+p.day;
}
// Recover only past holds caused by local-day UTC-midnight source dates.
// Other eligibility failures and outdated-copy holds stay held.
export function wasHeldByMelbourneDateBoundary(checkedAt,holdCreatedAt){
 const held=new Date(String(holdCreatedAt||"").replace(" ","T")+"Z");
 if(!Number.isFinite(held.getTime()))return false;
 const checked=Date.parse(checkedAt);
 return Number.isFinite(checked)&&checked>held.getTime()&&
  sourceCheckedWithinWindow(checkedAt,held);
}
export function acquisitionDraftEligible(row,now=new Date()){
 if(!row||row.campaign_status!=="active"||row.campaign_channel!=="email")return false;
 const email=normalizeEmail(row.contact_email),source=normalizePublicUrl(row.source_url);
 if(!email||email!==String(row.contact_email).trim().toLowerCase()||!source||row.contact_suppressed||row.status==="disqualified")return false;
 if(!sourceCheckedWithinWindow(row.source_checked_at,now))return false;
 return evaluateOutreachEligibility({...row,contact_email:email,contact_suppressed:Number(row.contact_suppressed)?1:0},
  {status:row.campaign_status,channel:row.campaign_channel,cta_url:row.cta_url,id:row.campaign_id},now).eligible;
}
async function requiredSchemaReady(db){
 const names=REQUIRED_TABLES.map(()=>"?").join(",");
 const rows=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ("+names+")").bind(...REQUIRED_TABLES).all();
 const found=new Set((rows.results||[]).map(x=>x.name));return REQUIRED_TABLES.every(name=>found.has(name));
}
// A provider-accepted original can later fail at the recipient server. A
// different future draft must never bypass a previous unresolved delivery
// issue just because the original draft is already marked 'sent'. This only
// gates automated ACQUISITION mail, never normal customer correspondence.
export async function hasOutstandingProspectDeliveryHold(db,prospectId){
 if(!db?.prepare||!prospectId)return true; // fail closed
 const found=await db.prepare(`SELECT 1 FROM acquisition_outreach_deliveries d
  JOIN acquisition_events e ON e.idempotency_key='bounce:lark:'||d.provider_message_id
  WHERE d.prospect_id=? AND d.status='sent' AND d.sent_at IS NOT NULL
    AND d.provider_message_id IS NOT NULL
    AND e.event_type='provider_blocked'
    AND e.evidence_class='provider_confirmed'
    AND e.created_by='scheduled-lark-bounce' LIMIT 1`)
  .bind(prospectId).first();
 return Boolean(found);
}
export async function crmContactStillEligible(env,row,now){
 if(await hasOutstandingProspectDeliveryHold(env.DB,row.prospect_id))return false;
 if(row.crm_person_id||row.crm_opportunity_id){
  if(!row.crm_person_id||!row.crm_opportunity_id)return false;
  const current=await env.DB.prepare(`SELECT e.id,o.next_action_at FROM enquiries e JOIN people p ON p.id=e.person_id JOIN opportunities o ON o.id=e.opportunity_id
   WHERE e.person_id=? AND e.opportunity_id=? AND lower(e.email)=? AND e.marketing_consent=1 AND e.marketing_consent_recorded_at IS NOT NULL
    AND e.contact_consent=1 AND e.contact_preference='email' AND p.do_not_contact=0
    AND lower(o.stage) NOT IN ('closed_not_proceeding','declined')
    AND NOT EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='INBOX' AND m.received_at>=e.created_at)
    AND NOT EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='SENT' AND m.received_at>=e.created_at AND NOT EXISTS (SELECT 1 FROM acquisition_events a WHERE a.prospect_id=? AND a.campaign_id=? AND a.event_type='message_sent' AND a.evidence_class='provider_confirmed' AND a.source_reference=m.message_id))
    AND NOT EXISTS (SELECT 1 FROM acquisition_events a WHERE a.prospect_id=? AND a.event_type IN ('reply_received','declined','unsubscribed','consultation_booked') AND a.occurred_at >= (SELECT MIN(x.sent_at) FROM acquisition_outreach_deliveries x JOIN acquisition_outreach_drafts d ON d.id=x.draft_id WHERE x.prospect_id=? AND d.follow_up_number=0 AND x.status='sent'))
    AND NOT EXISTS (SELECT 1 FROM activity_events a WHERE a.enquiry_id=e.id
     AND (lower(a.event_type) LIKE '%booking%' OR lower(a.event_type) LIKE '%reply%' OR lower(a.event_type) LIKE '%declin%' OR lower(a.event_type) LIKE '%complaint%')
     AND a.occurred_at>=e.created_at)
   ORDER BY e.created_at DESC LIMIT 1`)
   .bind(row.crm_person_id,row.crm_opportunity_id,String(row.contact_email).toLowerCase(),row.prospect_id,row.campaign_id,row.prospect_id,row.prospect_id).first();
  return Boolean(current)&&(!current.next_action_at||Date.parse(current.next_action_at)<=now.getTime());
 }
 const prior=await env.DB.prepare(`SELECT 1 FROM lark_mail_messages m
  WHERE (m.folder_id='INBOX' AND lower(m.from_email)=?) OR (m.folder_id='SENT' AND EXISTS
   (SELECT 1 FROM json_each(m.to_json) r WHERE lower(json_extract(r.value,'$.mail_address'))=?) AND NOT EXISTS (SELECT 1 FROM acquisition_events a WHERE a.prospect_id=? AND a.campaign_id=? AND a.event_type='message_sent' AND a.evidence_class='provider_confirmed' AND a.source_reference=m.message_id)) LIMIT 1`)
  .bind(String(row.contact_email).toLowerCase(),String(row.contact_email).toLowerCase(),row.prospect_id,row.campaign_id).first();
 return !prior;
}
function safeHeader(value,limit){return String(value??"").replace(/[\r\n\x00-\x1f\x7f]+/g," ").trim().slice(0,limit);}
async function holdDraft(env,row,reason){
 await env.DB.batch([
  env.DB.prepare(`INSERT OR IGNORE INTO acquisition_outreach_deliveries (id,draft_id,prospect_id,campaign_id,provider,status,error_code,idempotency_key)
   VALUES (?,?,?,?,?,'held',?,?)`).bind(crypto.randomUUID(),String(row.id),row.prospect_id,row.campaign_id,"lark_mail",reason,"acq-draft:"+row.id),
  env.DB.prepare("UPDATE acquisition_outreach_drafts SET status='held' WHERE id=? AND status='review_ready'").bind(String(row.id)),
 ]);
}
// Bounded fair draft selection across approved campaigns. The old oldest-40
// query hid new Game On drafts behind the legacy generic backlog. Preserve
// all contact, consent, copied-body, approval and provider-send checks.
export function prioritizeCampaignDrafts(candidates,plan,recent,globalCap,now=new Date()){
 const attempts=new Map((Array.isArray(recent)?recent:[]).map(x=>[
  String(x.campaign_id),Math.max(0,Number(x.attempts||0))
 ]));
 const gameOnActive=!plan||campaignSendShare(plan,GAME_ON_CAMPAIGN_ID,
  "system:campaign-research-preparation",now)>0;
 return (Array.isArray(candidates)?candidates:[]).map(row=>{
  const share=campaignSendShare(plan,row.campaign_id,row.campaign_created_by,now);
  const cap=campaignAttemptCap(globalCap,share);
  const used=attempts.get(String(row.campaign_id))||0;
  // Do not send a generic business pitch to clubs while the approved Game On
  // campaign is active. Missing plan also fails closed; don't alter drafts.
  if(gameOnActive&&row.sector==="club"&&row.campaign_id!==GAME_ON_CAMPAIGN_ID)return null;
  if(share===0||(cap!==null&&used>=cap))return null;
  const load=cap===null?2:used/Math.max(1,cap);
  return {row,load,queueRank:Number(row.rank_in_segment)||1};
 }).filter(Boolean).sort((a,b)=>
  a.load-b.load||a.queueRank-b.queueRank||
  String(a.row.send_after||a.row.draft_created_at||"").localeCompare(
   String(b.row.send_after||b.row.draft_created_at||""))||
  String(a.row.id).localeCompare(String(b.row.id))
 ).map(item=>item.row);
}
export async function processAcquisitionOutreach(env,now=new Date(),provider){
 let held=0;
 if(!env?.DB?.prepare)return result({status:"database_unavailable"});
 if(!inAcquisitionSendWindow(now))return result({status:"outside_send_window"});
 try{
  if(!(await requiredSchemaReady(env.DB)))return result({status:"schema_not_ready"});
  const smtpMode=provider?.transport==="smtp"&&env.EWM_OUTREACH_TRANSPORT==="smtp";
  if(provider?.transport==="smtp"&&!smtpMode)return result({status:"smtp_not_enabled"});
  if(smtpMode){
   if(env.EWM_IMAP_INBOUND_ENABLED!=="true")return result({status:"smtp_inbound_not_enabled",global_operational_blocker:true});
   // Separate live release prevents a credentialed preflight from silently
   // initiating customer outreach. Approval requires verified internal QA.
   if(env.EWM_SMTP_SEND_RELEASE!=="owner_verified")return result({status:"smtp_live_release_pending",global_operational_blocker:true});
   // No credential or any missing IMAP history => no sending. Do not use the
   // Lark API's stale last-synced timestamp as SMTP authorisation.
   if(!env.EWM_LARK_MAIL_CLIENT_PASSWORD)return result({status:"smtp_credentials_missing",global_operational_blocker:true});
  }else{
   if(!env.LARK_APP_SECRET||typeof provider?.accessToken!=="function")return result({status:"provider_not_configured"});
   const connection=await env.DB.prepare("SELECT status,granted_scopes,last_synced_at FROM lark_mail_connection WHERE id=1 LIMIT 1").first();
   if(connection?.status!=="connected"||!String(connection.granted_scopes||"").split(/\s+/).includes(SEND_SCOPE))return result({status:"send_scope_unavailable"});
   if(!larkHistoryCurrent(connection,now))return result({status:"lark_sent_history_stale",global_operational_blocker:true});
  }
  const since=melbourneDayStartUtc(now);
  const sent=await env.DB.prepare("SELECT COUNT(*) AS total FROM acquisition_outreach_deliveries WHERE status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?)").bind(since).first();
  const warmup=warmupSendLimit({
    verified_external_recipients_per_day:env.EWM_LARK_VERIFIED_EXTERNAL_LIMIT,
    account_limit_verified_at:env.EWM_LARK_LIMIT_VERIFIED_AT,
    deliverability_verified_at:env.EWM_LARK_HEALTH_VERIFIED_AT,
    approved_stage:env.EWM_LARK_WARMUP_STAGE,
    provider_health:env.EWM_LARK_HEALTH_STATE
   },now);
   if(Number(sent?.total||0)>=warmup.cap)return result({status:"melbourne_daily_cap",
    cap:warmup.cap,warmup_status:warmup.status});
  const policySchema=await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ewm_campaign_autopilot'").first();
  // The legacy exact-owner-release route remains valid if the new policy table is not ready.
  // Only a current, precisely scoped policy can authorise later template-matched drafts.
  const policyRelease=policySchema?` OR EXISTS (
     SELECT 1 FROM acquisition_events approved JOIN ewm_campaign_autopilot policy
       ON policy.campaign_id=d.campaign_id
     WHERE approved.idempotency_key='draft-release:'||d.id
       AND approved.event_type='draft_prepared' AND json_valid(approved.details_json)=1
       AND json_extract(approved.details_json,'$.review_action')='campaign_policy_auto_release'
       AND lower(json_extract(approved.details_json,'$.body_sha256'))=lower(d.body_sha256)
       AND json_extract(approved.details_json,'$.policy_campaign_id')=policy.campaign_id
       AND json_extract(approved.details_json,'$.template_version')=policy.template_version
       AND policy.status='active' AND datetime(policy.expires_at)>datetime('now')
       AND datetime(policy.approved_at)<=datetime('now')
       AND policy.sector=p.sector AND policy.source_restriction='public_business_source'
       AND p.source_type='public_business_source'
       AND policy.objective=c.objective AND policy.cta_url=c.cta_url
       AND d.created_by='system:campaign-autopilot'
       AND json_valid(d.eligibility_snapshot_json)=1
       AND json_extract(d.eligibility_snapshot_json,'$.approved_campaign_policy')=policy.campaign_id
       AND json_extract(d.eligibility_snapshot_json,'$.template_version')=policy.template_version
   )`:"";
  // Owner has authorised routine personalised B2B outreach through the
  // existing scheduled ChatGPT research handoff. Exact source and contact basis
  // are captured upstream, while this sender still checks suppressions,
  // provider access, previously sent mail and message identity.
  const qualifiedRelease=` OR EXISTS (
     SELECT 1 FROM acquisition_events prepared
      WHERE prepared.idempotency_key='draft-release:'||d.id
       AND prepared.event_type='draft_prepared'
       AND prepared.created_by='system:chatgpt-qualified-handoff'
       AND json_valid(prepared.details_json)=1
       AND json_extract(prepared.details_json,'$.review_action')='upstream_owner_authorized_release'
       AND lower(json_extract(prepared.details_json,'$.body_sha256'))=lower(d.body_sha256)
       AND d.created_by='system:chatgpt-qualified-handoff'
       AND p.source_type='public_business_source'
       AND p.contact_suppressed=0
       AND p.contact_basis<>'none'
   )`;
  const found=await env.DB.prepare(`WITH ranked AS (SELECT d.id,d.prospect_id,d.campaign_id,d.subject,d.body,d.body_sha256,d.eligibility_snapshot_json,d.follow_up_number,d.follow_up_reason,d.send_after,d.created_at AS draft_created_at,
    p.sector,p.contact_email,p.contact_basis,p.contact_evidence,p.contact_role,p.contact_address_source_url,p.contact_expectation_evidence,
    p.source_url,p.source_checked_at,p.contact_suppressed,p.crm_person_id,p.crm_opportunity_id,p.status,
    sent.status AS previous_delivery_status,sent.created_at AS previous_delivery_created_at,
    c.status AS campaign_status,c.channel AS campaign_channel,c.cta_url,c.created_by AS campaign_created_by,
    ROW_NUMBER() OVER(PARTITION BY d.campaign_id,p.sector ORDER BY COALESCE(d.send_after,d.created_at),d.id) AS rank_in_segment
   FROM acquisition_outreach_drafts d JOIN acquisition_prospects p ON p.id=d.prospect_id
    JOIN acquisition_campaigns c ON c.id=d.campaign_id LEFT JOIN acquisition_outreach_deliveries sent ON sent.draft_id=d.id
   WHERE c.status='active' AND c.channel='email'
   AND ((d.status='review_ready' AND sent.id IS NULL) OR
    (d.status='held' AND d.campaign_id='${GAME_ON_CAMPAIGN_ID}'
      AND d.created_by='system:campaign-autopilot' AND sent.status='held'
      AND sent.error_code='eligibility_changed' AND sent.provider_draft_id IS NULL
      AND sent.provider_message_id IS NULL AND sent.sent_at IS NULL))
   AND (d.send_after IS NULL OR d.send_after<=?)
   AND (EXISTS (SELECT 1 FROM acquisition_events approval
      WHERE approval.idempotency_key='draft-release:'||d.id AND approval.event_type='draft_prepared'
        AND json_valid(approval.details_json)=1
        AND json_extract(approval.details_json,'$.review_action')='explicit_owner_draft_release'
        AND lower(json_extract(approval.details_json,'$.body_sha256'))=lower(d.body_sha256))${policyRelease}${qualifiedRelease})
   ) SELECT * FROM ranked WHERE rank_in_segment<=12
   ORDER BY rank_in_segment ASC, COALESCE(send_after,draft_created_at) ASC LIMIT 60`).bind(now.toISOString()).all();
  if(!(found.results||[]).length)return result({status:"no_eligible_drafts"});
  // Use midnight Melbourne time for sender's global daily cap.
  const directionPlan=await readCampaignSendPlan(env);
  const used=await env.DB.prepare("SELECT campaign_id,COUNT(*) AS attempts FROM acquisition_outreach_deliveries WHERE status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?) GROUP BY campaign_id")
   .bind(since).all();
  const rows=prioritizeCampaignDrafts(found.results,directionPlan,used.results,warmup.cap,now);
  if(!rows.length)return result({status:"campaign_quota_or_audience_hold"});
  let token=null,socketConnect=null;
  if(smtpMode){
   try{socketConnect=provider?.connect||(await import("cloudflare:sockets")).connect;}
   catch{return result({status:"smtp_socket_unavailable",global_operational_blocker:true});}
  }else{
   try{token=await provider.accessToken(env);}catch{return result({status:"provider_token_unavailable"});}
  }
  for(const row of rows){
   // A held source date may be recovered only if it was the current
   // Melbourne calendar date but still future UTC at the original hold.
   if(row.previous_delivery_status==='held'&&
      !wasHeldByMelbourneDateBoundary(row.source_checked_at,row.previous_delivery_created_at))continue;
   const share=campaignSendShare(directionPlan,row.campaign_id,row.campaign_created_by,now);
   if(share===0)continue;
   const selectedMessage=campaignMessage(directionPlan?.campaigns?.find(c=>c.id===row.campaign_id));
   if(selectedMessage){
    let revision=null;
    try{revision=JSON.parse(String(row.eligibility_snapshot_json||"{}")).email_message_revision;}catch{}
    if(revision!==selectedMessage.revision){await holdDraft(env,row,"campaign_message_outdated");held++;continue;}
   }
   const campaignCap=campaignAttemptCap(warmup.cap,share);
   if(campaignCap!==null){
    const used=await env.DB.prepare("SELECT COUNT(*) AS attempts FROM acquisition_outreach_deliveries WHERE campaign_id=? AND status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?)")
     .bind(row.campaign_id,since).first();
    if(Number(used?.attempts||0)>=campaignCap)continue;
   }
   if(!acquisitionDraftEligible(row,now)){await holdDraft(env,row,"eligibility_changed");held++;continue;}
   if(!(await crmContactStillEligible(env,row,now))){await holdDraft(env,row,"contact_history_changed");held++;continue;}
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(row.body||"")))),x=>x.toString(16).padStart(2,"0")).join("");
   if(digest!==String(row.body_sha256||"").toLowerCase()||
      withApprovedEmailSignature(String(row.body||""))!==String(row.body||"")){
     await holdDraft(env,row,"message_hash_or_signature_changed");held++;continue;
   }
   const recipient=normalizeEmail(row.contact_email),subject=safeHeader(row.subject,180);
   if(!recipient||!subject||!row.body||String(row.body).length>8000||!(/^[0-9a-f-]{36}$/i).test(String(row.id))){await holdDraft(env,row,"message_invalid");held++;continue;}
   if(smtpMode){
    // Check CURRENT Lark correspondence in every selectable IMAP folder, not
    // the exhausted API cache. Any missing folder/error blocks sending.
    let currentHistory;
    try{currentHistory=await inspectLarkImapRecipient({connect:socketConnect,
     password:env.EWM_LARK_MAIL_CLIENT_PASSWORD,to:recipient});}
    catch{return result({status:"imap_correspondence_unverified",held,global_operational_blocker:true});}
    if(!currentHistory.safe){await holdDraft(env,row,"current_mail_history_contact");held++;continue;}
   }
   if(row.previous_delivery_status==='held'){
    // Keep the original delivery ID and provider idempotency key. Since no
    // Lark draft/send occurred, reset created_at so the new attempt counts
    // against today's Melbourne calendar cap; claim both rows transactionally.
    const recovered=await env.DB.batch([
     env.DB.prepare(`UPDATE acquisition_outreach_deliveries SET status='sending',
      error_code=NULL,created_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
      WHERE draft_id=? AND status='held' AND error_code='eligibility_changed'
       AND provider_draft_id IS NULL AND provider_message_id IS NULL AND sent_at IS NULL
       AND (SELECT COUNT(*) FROM acquisition_outreach_deliveries
        WHERE status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?))<?
       AND (SELECT COUNT(*) FROM acquisition_outreach_deliveries
        WHERE campaign_id=? AND status IN ('sent','uncertain','sending')
         AND datetime(created_at)>=datetime(?))<?
       AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries earlier
        JOIN acquisition_prospects other ON other.id=earlier.prospect_id
        WHERE lower(other.contact_email)=? AND earlier.status IN ('sent','sending','uncertain'))
       AND EXISTS (SELECT 1 FROM acquisition_prospects current_contact
        JOIN acquisition_outreach_drafts current_draft ON current_draft.prospect_id=current_contact.id
        JOIN acquisition_campaigns current_campaign ON current_campaign.id=current_draft.campaign_id
        WHERE current_contact.id=? AND lower(current_contact.contact_email)=?
         AND current_contact.contact_suppressed=0
         AND current_contact.status NOT IN ('disqualified','converted')
         AND current_draft.id=? AND current_draft.status='held'
         AND current_draft.body_sha256=? AND current_campaign.id=?
         AND current_campaign.status='active' AND current_campaign.channel='email')
       AND NOT EXISTS (SELECT 1 FROM people current_person
        WHERE lower(current_person.email)=? AND current_person.do_not_contact=1)`)
      .bind(row.id,since,warmup.cap,row.campaign_id,since,
       campaignCap===null?warmup.cap:campaignCap,recipient,
       row.prospect_id,recipient,row.id,row.body_sha256,row.campaign_id,recipient),
     env.DB.prepare(`UPDATE acquisition_outreach_drafts SET status='review_ready'
      WHERE id=? AND status='held' AND EXISTS
       (SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=acquisition_outreach_drafts.id
        AND x.status='sending' AND x.provider_draft_id IS NULL AND x.provider_message_id IS NULL)`).bind(row.id)
    ]);
    if(recovered.some(x=>Number(x?.meta?.changes||0)!==1))continue;
    console.log("ewm_date_boundary_hold_recovered",JSON.stringify({draft_id:row.id}));
   }else{
    // Atomically share the same daily/campaign cap and contact reservation
    // with manual webmail. Another draft for the SAME email must not claim
    // while any provider outcome for that address is sending or uncertain.
    const claim=await env.DB.prepare(`INSERT OR IGNORE INTO acquisition_outreach_deliveries
     (id,draft_id,prospect_id,campaign_id,provider,status,idempotency_key)
     SELECT ?,?,?,?,?,'sending',? WHERE
      (SELECT COUNT(*) FROM acquisition_outreach_deliveries
       WHERE status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?))<?
      AND (SELECT COUNT(*) FROM acquisition_outreach_deliveries
       WHERE campaign_id=? AND status IN ('sent','uncertain','sending')
       AND datetime(created_at)>=datetime(?))<?
      AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries earlier
       JOIN acquisition_prospects earlier_contact ON earlier_contact.id=earlier.prospect_id
       WHERE lower(earlier_contact.contact_email)=? AND (
        earlier.status IN ('sending','uncertain') OR
        (earlier.status='sent' AND COALESCE(?,0)=0)))
      AND EXISTS (SELECT 1 FROM acquisition_prospects current_contact
       JOIN acquisition_outreach_drafts current_draft ON current_draft.prospect_id=current_contact.id
       JOIN acquisition_campaigns current_campaign ON current_campaign.id=current_draft.campaign_id
       WHERE current_contact.id=? AND lower(current_contact.contact_email)=?
        AND current_contact.contact_suppressed=0
        AND current_contact.status NOT IN ('disqualified','converted')
        AND current_draft.id=? AND current_draft.status='review_ready'
        AND current_draft.body_sha256=?
        AND current_campaign.id=? AND current_campaign.status='active'
        AND current_campaign.channel='email')
      AND NOT EXISTS (SELECT 1 FROM people current_person
       WHERE lower(current_person.email)=? AND current_person.do_not_contact=1)`)
     .bind(crypto.randomUUID(),row.id,row.prospect_id,row.campaign_id,"lark_mail",
      "acq-draft:"+row.id,since,warmup.cap,row.campaign_id,since,
      campaignCap===null?warmup.cap:campaignCap,recipient,row.follow_up_number,
      row.prospect_id,recipient,row.id,row.body_sha256,row.campaign_id,recipient).run();
    if(Number(claim.meta?.changes||0)!==1)continue;
   }
   // Only approved text is sent. The optional HTML part measures directional
   // first-party opens/clicks; a tracking database fault falls back to plain text.
   const approvedBody=withApprovedEmailSignature(String(row.body));
   let raw=["From: "+MAILBOX,"To: "+recipient,"Subject: "+subject,"MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",
      provider.encode64(new TextEncoder().encode(approvedBody))].join("\r\n");
   try{
    const trackingToken=newTrackingToken(),tokenHash=await hashTrackingToken(trackingToken);
    const registered=await env.DB.prepare("INSERT OR IGNORE INTO acquisition_message_tracking "+
      "(token_hash,draft_id,prospect_id,campaign_id,sector,subject_style,cta_variant) VALUES (?,?,?,?,?,?,?)")
     .bind(tokenHash,row.id,row.prospect_id,row.campaign_id,row.sector,
       subjectStyle(subject),ctaVariant(approvedBody)).run();
    if(Number(registered.meta?.changes||0)===1)raw=buildTrackedMime({
     from:MAILBOX,to:recipient,subject,body:approvedBody,token:trackingToken,encode64:provider.encode64
    });
   }catch{
    console.error("ewm_acquisition_engagement_instrumentation_unavailable");
   }
   let sendStarted=false;
   try{
    // SMTP gives us an RFC Message-ID and a 250 acceptance response, not a
    // Lark provider message ID. Keep these identities strictly separate.
    let messageId=null,rfcMessageId=null;
    if(smtpMode){
     rfcMessageId="<ewm."+row.id.replace(/-/g,"")+"@energywithmark.com.au>";
     const sent=await submitLarkSmtp({connect:socketConnect,
      password:env.EWM_LARK_MAIL_CLIENT_PASSWORD,to:recipient,
      mime:"Message-ID: "+rfcMessageId+"\r\n"+raw});
     if(!sent.accepted)throw new Error("smtp_acceptance_missing");
     sendStarted=true;
    }else{
     const headers={authorization:"Bearer "+token,"content-type":"application/json; charset=utf-8",accept:"application/json"};
     const draft=await provider.larkJson(await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts",{method:"POST",headers,body:JSON.stringify({raw:provider.encode64url(new TextEncoder().encode(raw))})}));
     const draftId=draft.data?.draft?.id??draft.data?.draft?.draft_id??draft.data?.draft_id;if(!draftId)throw new Error("draft_not_confirmed");
     await env.DB.prepare("UPDATE acquisition_outreach_deliveries SET provider_draft_id=?,updated_at=CURRENT_TIMESTAMP WHERE draft_id=? AND status='sending'").bind(draftId,row.id).run();
     sendStarted=true;
     const sentPayload=await provider.larkJson(await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts/"+encodeURIComponent(draftId)+"/send",{method:"POST",headers}));
     messageId=String(sentPayload.data?.message_id||"");if(!messageId)throw new Error("send_response_missing_message_id");
    }
    const identity=acceptedOutreachIdentity({smtpMode,messageId,rfcMessageId});
    const sentAt=now.toISOString();
    await env.DB.batch([
     env.DB.prepare("UPDATE acquisition_outreach_deliveries SET status='sent',provider_message_id=?,sent_at=?,updated_at=CURRENT_TIMESTAMP WHERE draft_id=? AND status='sending'").bind(identity.providerMessageId,sentAt,row.id),
     env.DB.prepare(`INSERT OR IGNORE INTO acquisition_events (id,prospect_id,campaign_id,crm_person_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by,occurred_at)
      VALUES (?,?,?,?,'message_sent','provider_confirmed',?,?,?,'scheduled-acquisition-sender',?)`)
      .bind(crypto.randomUUID(),row.prospect_id,row.campaign_id,row.crm_person_id||null,
       identity.sourceReference,JSON.stringify(identity.details),
       "acq-sent:"+row.id,sentAt),
    ]);
    return result({status:"sent",attempted:1,accepted_by_lark:smtpMode?0:1,
     accepted_by_smtp:smtpMode?1:0,held,campaign_id:row.campaign_id});
   }catch(error){
    if(error?.submissionMayHaveOccurred===true)sendStarted=true;
    const state=sendStarted?"uncertain":"held";
    const code=error instanceof Error&&/^[a-z_]+_[a-z0-9_-]+$/i.test(error.message)?error.message.slice(0,48):"provider_error";
    await env.DB.prepare("UPDATE acquisition_outreach_deliveries SET status=?,error_code=?,updated_at=CURRENT_TIMESTAMP WHERE draft_id=? AND status='sending'").bind(state,code,row.id).run();
    if(!sendStarted)await env.DB.prepare("UPDATE acquisition_outreach_drafts SET status='held' WHERE id=?").bind(row.id).run();
    if(sendStarted&&policySchema){
     // Provider uncertainty can mean a delivered email without a returned ID.
     // Pause this exact campaign instead of risking repeated or continuing sends.
     await env.DB.batch([
      env.DB.prepare("UPDATE ewm_campaign_autopilot SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status='active'").bind(row.campaign_id),
      env.DB.prepare("UPDATE acquisition_campaigns SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active' AND EXISTS(SELECT 1 FROM ewm_campaign_autopilot a WHERE a.campaign_id=acquisition_campaigns.id)").bind(row.campaign_id)
     ]);
    }
    if(sendStarted)return result({status:"uncertain",attempted:1,uncertain:1,held});
    held++;
   }
  }
  return result({status:held?"held":"no_sendable_draft",held});
 }catch(error){
  const code=error instanceof Error&&/^[a-z_]+_[a-z0-9_-]+$/i.test(error.message)?error.message.slice(0,48):"acquisition_send_failed";
  console.error("ewm_acquisition_send_failed",code);
  return result({status:"temporarily_unavailable",held});
 }
}
