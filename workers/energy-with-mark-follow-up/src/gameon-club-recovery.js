import {melbourneDayStartUtc} from "../../../functions/melbourne-send-day.mjs";
// Existing verified sporting club research -> CURRENT owner-approved Game On draft.
// Research-only preparation while Lark API is down. Never sends or grants authority.
// Original released generic draft is preserved as HELD only after exact replacement.
import {evaluateOutreachEligibility,normalizeEmail} from "../../../functions/acquisition-policy.mjs";
import {policyPermitsProspect} from "../../../functions/campaign-autopilot-policy.mjs";
import {usableSavedWhy} from "../../../functions/acquisition-why-policy.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {campaignMessage,renderCampaignMessage,GAME_ON_MESSAGE_CAMPAIGN_ID} from "../../../functions/campaign-message.mjs";
import {readCampaignSendPlan,campaignSendShare} from "./campaign-send-authority.js";
const GENERIC="e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506";
const sha=async v=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(v)))),x=>x.toString(16).padStart(2,"0")).join("");
const token=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
export function validRecoverySource(row,now=new Date()){
 if(!row||row.sector!=="club"||row.status!=="qualified"||
    row.source_type!=="public_business_source"||Number(row.contact_suppressed)!==0||
    row.original_status!=="review_ready"||
    row.original_created_by!=="system:chatgpt-qualified-handoff"||
    row.original_campaign_id!==GENERIC||
    row.original_release_action!=="upstream_owner_authorized_release"||
    row.original_release_created_by!=="system:chatgpt-qualified-handoff"||
    String(row.original_release_hash||"").toLowerCase()!==String(row.original_body_sha256||"").toLowerCase()||
    row.crm_person_id||row.crm_opportunity_id||!normalizeEmail(row.contact_email)||
    row.contact_basis==="none"||!row.contact_evidence||!row.contact_expectation_evidence)return false;
 const when=Date.parse(row.source_checked_at||"");
 return Number.isFinite(when)&&when<=now.getTime()+86400000&&now.getTime()-when<90*86400000;
}
export async function recoverReviewedClubsForGameOn(env,now=new Date()){
 if(!env?.DB?.prepare||!env?.EWM_MEDIA||
   ["true","isolated"].includes(String(env.EWM_WORKER_PREVIEW||"")))
  return {status:"unavailable",created:0,external_sent:0};
 const db=env.DB,plan=await readCampaignSendPlan(env);
 const policy=await db.prepare("SELECT a.*,c.status AS campaign_status,c.channel,c.objective AS campaign_objective,c.cta_url AS campaign_cta,c.created_by AS campaign_created_by FROM ewm_campaign_autopilot a JOIN acquisition_campaigns c ON c.id=a.campaign_id WHERE a.campaign_id=? LIMIT 1")
  .bind(GAME_ON_MESSAGE_CAMPAIGN_ID).first();
 const settings=plan?.campaigns?.find(x=>x.id===GAME_ON_MESSAGE_CAMPAIGN_ID);
 const campaign={id:GAME_ON_MESSAGE_CAMPAIGN_ID,status:policy?.campaign_status,
  channel:policy?.channel,objective:policy?.campaign_objective,cta_url:policy?.campaign_cta,
  email_message:settings?.email_message};
 if(!policyPermitsProspect(policy,{sector:"club",source_type:"public_business_source"},campaign,now)||
  !settings||settings.status!=="active"||settings.sending!=="owner_approved_campaign_scope"||
  campaignSendShare(plan,GAME_ON_MESSAGE_CAMPAIGN_ID,policy.campaign_created_by,now)!==50||
  !campaignMessage(campaign)||campaignMessage(campaign).revision!==settings.email_message?.revision)
  return {status:"approved_gameon_scope_unavailable",created:0,external_sent:0};
 const harm=await db.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE campaign_id=? AND event_type IN ('unsubscribed','bounce','provider_blocked') AND occurred_at>=?")
  .bind(GAME_ON_MESSAGE_CAMPAIGN_ID,policy.approved_at).first();
 if(Number(harm?.n||0)>=2)return {status:"campaign_harm_hold",created:0,external_sent:0};
 const since=melbourneDayStartUtc(now);
 const usage=await db.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN datetime(created_at)>=datetime(?) THEN 1 ELSE 0 END) AS last_day FROM acquisition_outreach_drafts WHERE campaign_id=? AND created_by='system:campaign-autopilot'")
  .bind(since,GAME_ON_MESSAGE_CAMPAIGN_ID).first();
 // No campaign-lifetime draft cap; retain the existing per-day automated rate.
  const budget=Math.max(0,Math.min(5,Number(policy.max_daily_drafts)-Number(usage?.last_day||0)));
 if(!budget)return {status:"approved_campaign_draft_budget_used",created:0,external_sent:0};
 const sql=[
 "SELECT p.*,g.id AS original_id,g.status AS original_status,g.created_by AS original_created_by,",
 "g.campaign_id AS original_campaign_id,g.body AS original_body,g.body_sha256 AS original_body_sha256,",
 "json_extract(e.details_json,'$.review_action') AS original_release_action,",
 "json_extract(e.details_json,'$.body_sha256') AS original_release_hash,",
 "e.created_by AS original_release_created_by,w.details_json AS why_details",
 "FROM acquisition_prospects p",
 "JOIN acquisition_outreach_drafts g ON g.prospect_id=p.id AND g.campaign_id=?",
 "JOIN acquisition_events e ON e.idempotency_key='draft-release:'||g.id",
 "AND e.event_type='draft_prepared' AND json_valid(e.details_json)=1",
 "JOIN acquisition_events w ON w.id=(SELECT id FROM acquisition_events WHERE prospect_id=p.id",
 "AND event_type='research_logged' AND json_valid(details_json)=1",
 "AND json_extract(details_json,'$.kind')='checked_outreach_reason_v1' ORDER BY rowid DESC LIMIT 1)",
 "WHERE p.sector='club' AND p.status='qualified' AND p.source_type='public_business_source'",
 "AND p.contact_suppressed=0 AND g.status='review_ready'",
 "AND g.created_by='system:chatgpt-qualified-handoff'",
 "AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=g.id)",
 "AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts v WHERE v.prospect_id=p.id AND v.campaign_id=?)",
 "ORDER BY p.source_checked_at DESC,p.created_at LIMIT 35"].join(" ");
 const source=await db.prepare(sql).bind(GENERIC,GAME_ON_MESSAGE_CAMPAIGN_ID).all();
 let created=0,skipped=0,reviewed=0;
 for(const p of source.results||[]){
  if(created>=budget)break;
  reviewed++;
  if(!validRecoverySource(p,now)||await sha(p.original_body)!==String(p.original_body_sha256||"").toLowerCase()){
   skipped++;continue;
  }
  let why;
  try{why=usableSavedWhy(JSON.parse(p.why_details),p,now);}catch{}
  if(!why||!evaluateOutreachEligibility(p,campaign,now).eligible){skipped++;continue;}
  const email=normalizeEmail(p.contact_email);
  const [person,prior,history,events]=await Promise.all([
   db.prepare("SELECT 1 FROM people WHERE lower(email)=? AND do_not_contact=1 LIMIT 1").bind(email).first(),
   db.prepare("SELECT 1 FROM acquisition_outreach_deliveries x JOIN acquisition_prospects q ON q.id=x.prospect_id WHERE lower(q.contact_email)=? LIMIT 1").bind(email).first(),
   db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=? OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) z WHERE lower(json_extract(z.value,'$.mail_address'))=?)) LIMIT 1").bind(email,email).first(),
   db.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','consultation_booked','message_sent') LIMIT 1").bind(p.id).first()
  ]);
  if(person||prior||history||events){skipped++;continue;}
  const secret=token(),unsub="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+secret;
  let rendered;
  try{rendered=renderCampaignMessage(campaign,p,why.fact,unsub);}catch{}
  if(!rendered||rendered.revision!==settings.email_message.revision){skipped++;continue;}
  const body=withApprovedEmailSignature(rendered.body);
  if(body.length>8000||!body.includes(unsub)){skipped++;continue;}
  const draftId=crypto.randomUUID(),digest=await sha(body);
  const eligibility=JSON.stringify({...evaluateOutreachEligibility(p,campaign,now),
   owner_approval_pending:false,approved_campaign_policy:policy.campaign_id,
   template_version:policy.template_version,source_specific_reason:why.fact,
   source_checked_url:why.source_url,send_requires_live_recheck:true,
   email_message_revision:rendered.revision,original_generic_draft_id:p.original_id});
  const release=JSON.stringify({review_action:"campaign_policy_auto_release",
   body_sha256:digest,policy_campaign_id:policy.campaign_id,
   template_version:policy.template_version,original_generic_draft_id:p.original_id,
   not_a_provider_send:true});
  const write=await db.batch([
   db.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES(?,?)")
    .bind(await sha(secret),p.id),
   db.prepare("INSERT OR IGNORE INTO acquisition_outreach_drafts (id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by) SELECT ?,?,?,'email',?,?,?,'review_ready',?,?,'system:campaign-autopilot' FROM acquisition_outreach_drafts g WHERE g.id=? AND g.status='review_ready' AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=g.id)")
    .bind(draftId,p.id,GAME_ON_MESSAGE_CAMPAIGN_ID,rendered.subject,body,eligibility,digest,"gameon-recovered:"+p.id,p.original_id),
   db.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,campaign_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by) SELECT ?,?,?,'draft_prepared','owner_reported',?,?,?,'system:campaign-autopilot' FROM acquisition_outreach_drafts d WHERE d.id=? AND d.status='review_ready'")
    .bind(crypto.randomUUID(),p.id,GAME_ON_MESSAGE_CAMPAIGN_ID,draftId,release,"draft-release:"+draftId,draftId),
   db.prepare("UPDATE acquisition_outreach_drafts SET status='held' WHERE id=? AND status='review_ready' AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=acquisition_outreach_drafts.id) AND EXISTS(SELECT 1 FROM acquisition_outreach_drafts n WHERE n.id=? AND n.status='review_ready' AND n.campaign_id=?)")
    .bind(p.original_id,draftId,GAME_ON_MESSAGE_CAMPAIGN_ID)
  ]);
  if(write.every((x,i)=>i===0||Number(x?.meta?.changes||0)===1))created++;
  else skipped++;
 }
 return {status:"approved_gameon_recovery",reviewed,created,skipped,
  target_revision:settings.email_message.revision,external_sent:0};
}
