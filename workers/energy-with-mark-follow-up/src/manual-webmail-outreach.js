// Temporary owner-operated Lark webmail fallback, independent of Lark's developer API.
// The existing sender's eligibility, release, allocation and Melbourne daily cap apply.
// Only actual browser Sent-folder confirmation may mark one reserved draft as sent.
import {inAcquisitionSendWindow,acquisitionDraftEligible,crmContactStillEligible,
 prioritizeCampaignDrafts} from "./acquisition-outreach.js";
import {warmupSendLimit} from "../../../functions/outreach-warmup-policy.mjs";
import {melbourneDayStartUtc} from "../../../functions/melbourne-send-day.mjs";
import {readCampaignSendPlan,campaignSendShare,campaignAttemptCap} from "./campaign-send-authority.js";
import {campaignMessage} from "../../../functions/campaign-message.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {messageForNativeLarkSignature} from "../../../functions/manual-webmail-signature.mjs";
import {normalizeEmail} from "../../../functions/acquisition-policy.mjs";
const MAILBOX="mark@energywithmark.com.au";
const KEY="manual_webmail_reserved";
// Testable atomic reservation used by both manual webmail and the shared Outbox.
export const MANUAL_WEBMAIL_RESERVATION_SQL="INSERT OR IGNORE INTO acquisition_outreach_deliveries "+
  "(id,draft_id,prospect_id,campaign_id,provider,status,error_code,idempotency_key) "+
  "SELECT ?,?,?,?,?, 'sending',?,? WHERE "+
  "(SELECT COUNT(*) FROM acquisition_outreach_deliveries WHERE status IN "+
  "('sent','uncertain','sending') AND datetime(created_at)>=datetime(?))<? "+
  "AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries WHERE status='sending' AND error_code=?) "+
  "AND (SELECT COUNT(*) FROM acquisition_outreach_deliveries WHERE campaign_id=? AND status IN "+
  "('sent','uncertain','sending') AND datetime(created_at)>=datetime(?))<? "+
  "AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries earlier "+
  "JOIN acquisition_prospects other ON other.id=earlier.prospect_id "+
  "WHERE lower(other.contact_email)=? AND earlier.status IN ('sending','uncertain','sent')) "+
  "AND EXISTS (SELECT 1 FROM acquisition_prospects current_contact "+
  "JOIN acquisition_outreach_drafts current_draft ON current_draft.prospect_id=current_contact.id "+
  "JOIN acquisition_campaigns current_campaign ON current_campaign.id=current_draft.campaign_id "+
  "WHERE current_contact.id=? AND lower(current_contact.contact_email)=? "+
  "AND current_contact.contact_suppressed=0 "+
  "AND current_contact.status NOT IN ('disqualified','converted') "+
  "AND current_draft.id=? AND current_draft.status='review_ready' "+
  "AND current_draft.body_sha256=? AND current_campaign.id=? "+
  "AND current_campaign.status='active' AND current_campaign.channel='email') "+
  "AND NOT EXISTS (SELECT 1 FROM people current_person "+
  "WHERE lower(current_person.email)=? AND current_person.do_not_contact=1)";
const sha=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
 new TextEncoder().encode(String(value)))),b=>b.toString(16).padStart(2,"0")).join("");
const validSubject=s=>typeof s==="string"&&s.trim().length>0&&s.length<=180&&!/[\r\n\x00-\x1f\x7f]/.test(s);
export function approvedRelease(row,now=new Date()){
 if(!row||row.release_event_type!=="draft_prepared"||!row.release_json||
   Number(row.contact_suppressed)!==0)return false;
 let data,snapshot;
 try{data=JSON.parse(row.release_json);snapshot=JSON.parse(row.eligibility_snapshot_json||"{}");}
 catch{return false;}
 if(String(data.body_sha256||"").toLowerCase()!==String(row.body_sha256||"").toLowerCase())
  return false;
 if(data.review_action==="explicit_owner_draft_release")return true;
 if(data.review_action==="upstream_owner_authorized_release")
  return row.release_created_by==="system:chatgpt-qualified-handoff"&&
    row.created_by==="system:chatgpt-qualified-handoff"&&
    row.source_type==="public_business_source"&&row.contact_basis!=="none"&&
    Number(row.contact_suppressed)===0;
 if(data.review_action==="campaign_policy_auto_release")
  return row.created_by==="system:campaign-autopilot"&&
   row.policy_status==="active"&&Date.parse(row.policy_expires_at)>now.getTime()&&
   Date.parse(row.policy_approved_at)<=now.getTime()&&
   data.policy_campaign_id===row.campaign_id&&
   data.template_version===row.policy_template_version&&
   snapshot.approved_campaign_policy===row.campaign_id&&
   snapshot.template_version===row.policy_template_version&&
   row.policy_sector===row.sector&&row.policy_source_restriction==="public_business_source"&&
   row.source_type==="public_business_source"&&
   row.policy_objective===row.campaign_objective&&row.policy_cta_url===row.cta_url;
 return false;
}
const FIELDS="d.id,d.prospect_id,d.campaign_id,d.subject,d.body,d.body_sha256,d.eligibility_snapshot_json,"+
 "d.send_after,d.created_at AS draft_created_at,d.follow_up_number,d.created_by,"+
 "p.organization_name,p.contact_name,p.sector,p.contact_email,p.contact_basis,p.contact_evidence,"+
 "p.contact_role,p.contact_address_source_url,p.contact_expectation_evidence,p.source_url,p.source_checked_at,"+
 "p.source_type,p.contact_suppressed,p.crm_person_id,p.crm_opportunity_id,p.status,"+
 "c.name AS campaign_name,c.status AS campaign_status,c.channel AS campaign_channel,"+
 "c.cta_url,c.objective AS campaign_objective,c.created_by AS campaign_created_by,"+
 "release.event_type AS release_event_type,release.created_by AS release_created_by,"+
 "release.details_json AS release_json,"+
 "policy.status AS policy_status,policy.expires_at AS policy_expires_at,"+
 "policy.approved_at AS policy_approved_at,policy.template_version AS policy_template_version,"+
 "policy.sector AS policy_sector,policy.source_restriction AS policy_source_restriction,"+
 "policy.objective AS policy_objective,policy.cta_url AS policy_cta_url";
const JOINS=" FROM acquisition_outreach_drafts d JOIN acquisition_prospects p ON p.id=d.prospect_id"+
 " JOIN acquisition_campaigns c ON c.id=d.campaign_id"+
 " JOIN acquisition_events release ON release.idempotency_key='draft-release:'||d.id"+
 " LEFT JOIN ewm_campaign_autopilot policy ON policy.campaign_id=d.campaign_id";
const baseWhere=" WHERE d.status='review_ready' AND c.status='active' AND c.channel='email'"+
 " AND p.contact_suppressed=0 AND (d.send_after IS NULL OR d.send_after<=?)"+
 " AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id)";
async function readCandidateRows(env,now){
 const sql="WITH ranked AS (SELECT "+FIELDS+",ROW_NUMBER() OVER(PARTITION BY d.campaign_id,p.sector "+
  "ORDER BY COALESCE(d.send_after,d.created_at),d.id) AS rank_in_segment"+
  JOINS+baseWhere+") SELECT * FROM ranked WHERE rank_in_segment<=12 "+
  "ORDER BY rank_in_segment,COALESCE(send_after,draft_created_at),id LIMIT 60";
 const response=await env.DB.prepare(sql).bind(now.toISOString()).all();
 return response.results||[];
}
async function recentUsage(env,now){
 const since=melbourneDayStartUtc(now);
 const warmup=warmupSendLimit({
  verified_external_recipients_per_day:env.EWM_LARK_VERIFIED_EXTERNAL_LIMIT,
  account_limit_verified_at:env.EWM_LARK_LIMIT_VERIFIED_AT,
  deliverability_verified_at:env.EWM_LARK_HEALTH_VERIFIED_AT,
  approved_stage:env.EWM_LARK_WARMUP_STAGE,provider_health:env.EWM_LARK_HEALTH_STATE},now);
 const total=await env.DB.prepare("SELECT COUNT(*) AS n FROM acquisition_outreach_deliveries "+
  "WHERE status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?)")
  .bind(since).first();
 const byCampaign=await env.DB.prepare("SELECT campaign_id,COUNT(*) AS attempts FROM "+
  "acquisition_outreach_deliveries WHERE status IN ('sent','uncertain','sending')"+
  " AND datetime(created_at)>=datetime(?) GROUP BY campaign_id").bind(since).all();
 return {since,warmup,used:Number(total?.n||0),recent:byCampaign.results||[]};
}
async function safeRow(env,row,plan,now){
 if(!approvedRelease(row,now)||row.follow_up_number!==0&&row.follow_up_number!==null)
  return false;
 const share=campaignSendShare(plan,row.campaign_id,row.campaign_created_by,now);
 if(share===0)return false;
 const configured=campaignMessage(plan?.campaigns?.find(c=>c.id===row.campaign_id));
 if(configured){
  let revision;
  try{revision=JSON.parse(row.eligibility_snapshot_json||"{}").email_message_revision;}catch{}
  if(revision!==configured.revision)return false;
 }
 if(!acquisitionDraftEligible(row,now)||!await crmContactStillEligible(env,row,now))return false;
 const digest=await sha(row.body);
 if(digest!==String(row.body_sha256||"").toLowerCase()||
  withApprovedEmailSignature(String(row.body||""))!==row.body||
  !messageForNativeLarkSignature(row.body)||
  !validSubject(row.subject)||!normalizeEmail(row.contact_email)||
  String(row.body||"").length>8000)return false;
 const already=await env.DB.prepare("SELECT 1 FROM acquisition_outreach_deliveries x "+
  "JOIN acquisition_prospects p ON p.id=x.prospect_id WHERE lower(p.contact_email)=? "+
  "AND x.status IN ('sent','sending','uncertain') LIMIT 1")
  .bind(normalizeEmail(row.contact_email)).first();
 if(already)return false;
 return true;
}
export async function manualWebmailQueue(env,now=new Date()){
 if(!env?.DB?.prepare||!env?.EWM_MEDIA)return {status:"storage_unavailable",rows:[]};
 const usage=await recentUsage(env,now);
 if(!inAcquisitionSendWindow(now))return {status:"outside_send_window",rows:[],usage};
 if(usage.used>=usage.warmup.cap)return {status:"melbourne_daily_cap",rows:[],usage};
 const plan=await readCampaignSendPlan(env);
 const rows=await readCandidateRows(env,now);
 const ranked=prioritizeCampaignDrafts(rows.filter(r=>approvedRelease(r,now)),plan,
  usage.recent,usage.warmup.cap,now);
 const candidates=[];
 for(const row of ranked){
  if(candidates.length>=3)break;
  if(await safeRow(env,row,plan,now))candidates.push(row);
 }
 return {status:candidates.length?"ready":"no_eligible_drafts",rows:candidates,usage};
}
function safePublic(row){
 return {id:row.id,campaign_id:row.campaign_id,campaign:row.campaign_name,
  organization:row.organization_name,recipient:normalizeEmail(row.contact_email),
  subject:row.subject,body:row.body,
  body_for_lark:messageForNativeLarkSignature(row.body),
  uses_native_lark_signature:true,body_sha256:row.body_sha256,
  source_checked_at:row.source_checked_at};
}
export async function manualWebmailView(env,now=new Date()){
 const inProgress=await env.DB.prepare("SELECT "+FIELDS+JOINS+
  " JOIN acquisition_outreach_deliveries x ON x.draft_id=d.id"+
  " WHERE x.status='sending' AND x.error_code=? AND x.provider_draft_id IS NULL"+
  " AND x.provider_message_id IS NULL ORDER BY x.created_at DESC LIMIT 1")
  .bind(KEY).first();
 const queue=await manualWebmailQueue(env,now);
 return {status:inProgress?"awaiting_webmail_confirmation":queue.status,
  reserved:inProgress?safePublic(inProgress):null,
  candidate:!inProgress&&queue.rows.length?safePublic(queue.rows[0]):null,
  usage:queue.usage,mailbox:MAILBOX,
  caution:"You must check current Lark webmail Inbox and Sent before sending. API mail history may be stale."};
}
export async function manualWebmailReserve(env,id,hasCheckedInbox,now=new Date()){
 if(!hasCheckedInbox)return {status:"lark_inbox_sent_review_required"};
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(String(id||"")))return {status:"invalid_draft_id"};
 const queue=await manualWebmailQueue(env,now);
 if(queue.status!=="ready")return {status:queue.status};
 const row=queue.rows.find(x=>x.id===id);
 if(!row)return {status:"draft_is_not_currently_eligible"};
 const usage=queue.usage,cap=usage.warmup.cap;
 const plan=await readCampaignSendPlan(env);
 const share=campaignSendShare(plan,row.campaign_id,row.campaign_created_by,now);
 const perCampaign=campaignAttemptCap(cap,share);
 if(share===0||perCampaign===0)return {status:"campaign_allocation_exhausted"};
 // Reserve using the same delivery record checked by the API sender.
 // All limits are repeated inside the atomic INSERT, so competing owner tabs
 // cannot obtain two simultaneous reservations or bypass campaign share.
 const claim=await env.DB.prepare(MANUAL_WEBMAIL_RESERVATION_SQL)
  .bind(crypto.randomUUID(),row.id,row.prospect_id,row.campaign_id,"lark_mail",
   KEY,"acq-draft:"+row.id,usage.since,cap,KEY,row.campaign_id,usage.since,
   perCampaign===null?cap:perCampaign,normalizeEmail(row.contact_email),
   row.prospect_id,normalizeEmail(row.contact_email),row.id,row.body_sha256,
   row.campaign_id,normalizeEmail(row.contact_email)).run();
 if(Number(claim?.meta?.changes||0)!==1)return {status:"reservation_conflict_or_cap"};
 return {status:"reserved",draft:safePublic(row),mailbox:MAILBOX,
  note:"Reserved in CRM. Send EXACTLY this approved message using the connected Lark webmail tab, then independently check its Sent folder."};
}
export async function manualWebmailFinish(env,id,action,confirmation,now=new Date()){
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(String(id||"")))return {status:"invalid_draft_id"};
 const reserved=await env.DB.prepare("SELECT "+FIELDS+JOINS+
  " JOIN acquisition_outreach_deliveries x ON x.draft_id=d.id"+
  " WHERE d.id=? AND x.status='sending' AND x.error_code=?"+
  " AND x.provider_draft_id IS NULL AND x.provider_message_id IS NULL")
  .bind(id,KEY).first();
 if(!reserved)return {status:"reservation_not_active_or_already_recorded"};
 const valid=action==="sent"&&confirmation?.observed_sent_folder===true&&
  confirmation?.native_signature_portrait_confirmed===true&&
  !!messageForNativeLarkSignature(reserved.body)&&
  confirmation?.recipient===normalizeEmail(reserved.contact_email)&&
  confirmation?.subject===reserved.subject;
 if(action!=="uncertain"&&!valid)return {status:"sent_folder_evidence_required"};
 if(action==="uncertain"){
  await env.DB.prepare("UPDATE acquisition_outreach_deliveries SET status='uncertain',"+
   "error_code='manual_webmail_outcome_unverified',updated_at=CURRENT_TIMESTAMP "+
   "WHERE draft_id=? AND status='sending' AND error_code=?").bind(id,KEY).run();
  return {status:"uncertain",sent:false,note:"Held. Do not resend automatically; review Lark Sent folder."};
 }
 const sentAt=now.toISOString();
 const outcome=await env.DB.batch([
  env.DB.prepare("UPDATE acquisition_outreach_deliveries SET status='sent',"+
   "error_code='owner_observed_not_api_verified',sent_at=?,updated_at=CURRENT_TIMESTAMP WHERE draft_id=?"+
   " AND status='sending' AND error_code=?").bind(sentAt,id,KEY),
  env.DB.prepare("INSERT OR IGNORE INTO acquisition_events "+
   "(id,prospect_id,campaign_id,crm_person_id,event_type,evidence_class,source_reference,"+
   "details_json,idempotency_key,created_by,occurred_at) VALUES "+
   "(?,?,?,?,'message_sent','owner_reported',?,?,?,'owner-manual-lark-webmail',?)")
   .bind(crypto.randomUUID(),reserved.prospect_id,reserved.campaign_id,
    reserved.crm_person_id||null,"manual-webmail:"+id,
    JSON.stringify({provider:"lark_webmail",recipient:normalizeEmail(reserved.contact_email),
     subject:reserved.subject,approved_body_sha256:reserved.body_sha256,
     evidence:"owner_observed_in_lark_sent_folder",
     native_lark_signature_portrait_owner_confirmed:true,
     plain_text_signoff_replaced_by_rich_signature:true,
     provider_message_id:null,not_api_verified:true}),
    "acq-sent:"+id,sentAt)
 ]);
 if(Number(outcome[0]?.meta?.changes||0)!==1)return {status:"not_recorded_retry_readonly"};
 return {status:"sent_owner_verified",sent:true,draft_id:id,
  evidence:"owner_observed_lark_sent_folder_not_api_verified"};
}
