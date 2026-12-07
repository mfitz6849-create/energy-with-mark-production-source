import {melbourneDayStartUtc} from "../../../functions/melbourne-send-day.mjs";
import {evaluateOutreachEligibility,createPersonalizedDraft} from "../../../functions/acquisition-policy.mjs";
import {usableSavedWhy} from "../../../functions/acquisition-why-policy.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {policyPermitsProspect} from "../../../functions/campaign-autopilot-policy.mjs";
import {readCampaignSendPlan,campaignSendShare} from "./campaign-send-authority.js";
import {campaignMessage,renderCampaignMessage} from "../../../functions/campaign-message.mjs";
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");
const goodEmail=x=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(x||""));
export async function prepareApprovedCampaignDrafts(env,now=new Date()){
 const db=env?.DB;if(!db)return {status:"no_database",created:0};
 const schema=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ewm_campaign_autopilot'").first();
 if(!schema)return {status:"policy_schema_pending",created:0};
 const mail=await db.prepare("SELECT status,granted_scopes FROM lark_mail_connection WHERE id=1").first();
 const sent=await db.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='SENT'").first();
 if(mail?.status!=="connected"||!String(mail.granted_scopes||"").split(/\s+/).includes("mail:user_mailbox.message:send")||Number(sent?.backfill_complete)!==1)
  return {status:"mail_sent_history_not_ready",created:0};
 const expired=await db.prepare("SELECT campaign_id FROM ewm_campaign_autopilot WHERE status='active' AND expires_at<=? LIMIT 10").bind(now.toISOString()).all();
 for(const policy of expired.results||[]){
  await db.batch([
   db.prepare("UPDATE ewm_campaign_autopilot SET status='expired',updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status='active'").bind(policy.campaign_id),
   db.prepare("UPDATE acquisition_campaigns SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'").bind(policy.campaign_id)
  ]);
 }
 const policies=await db.prepare("SELECT a.*,c.status AS campaign_status,c.channel,c.objective AS campaign_objective,c.cta_url AS campaign_cta,c.created_by AS campaign_created_by FROM ewm_campaign_autopilot a JOIN acquisition_campaigns c ON c.id=a.campaign_id WHERE a.status='active' AND a.expires_at>? ORDER BY a.approved_at ASC LIMIT 5").bind(now.toISOString()).all();
 let created=0,held=0,reviewed=0;
 const campaignPlan=await readCampaignSendPlan(env);
 for(const a of policies.results||[]){
  // No NEW autonomous drafts before the exact campaign's own approval and
  // positive sending allocation have both been recorded.
  if(a.campaign_created_by==="system:campaign-research-preparation"&&
     !campaignSendShare(campaignPlan,a.campaign_id,a.campaign_created_by,now))continue;
  const settings=campaignPlan?.campaigns?.find(c=>c.id===a.campaign_id);
  const campaign={id:a.campaign_id,status:a.campaign_status,channel:a.channel,objective:a.campaign_objective,cta_url:a.campaign_cta,...(settings?{email_message:settings.email_message}: {})};
  if(!policyPermitsProspect(a,{sector:a.sector,source_type:"public_business_source"},campaign,now))continue;
  const harm=await db.prepare("SELECT COUNT(*) total FROM acquisition_events WHERE campaign_id=? AND event_type IN ('unsubscribed','bounce','provider_blocked') AND occurred_at>=?").bind(a.campaign_id,a.approved_at).first();
  if(Number(harm?.total||0)>=2){
   await db.batch([
    db.prepare("UPDATE ewm_campaign_autopilot SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status='active'").bind(a.campaign_id),
    db.prepare("UPDATE acquisition_campaigns SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'").bind(a.campaign_id)
   ]);
   continue;
  }
  const before=melbourneDayStartUtc(now);
  const usage=await db.prepare("SELECT COUNT(*) total,SUM(CASE WHEN datetime(created_at)>=datetime(?) THEN 1 ELSE 0 END) last_day FROM acquisition_outreach_drafts WHERE campaign_id=? AND created_by='system:campaign-autopilot'").bind(before,a.campaign_id).first();
  // Preparation is bounded per run and per Melbourne day, never by a campaign-lifetime queue ceiling.
   const budget=Math.max(0,Math.min(5,Number(a.max_daily_drafts)-Number(usage?.last_day||0)));
  if(!budget)continue;
  let policyCreated=0;
  const candidates=await db.prepare("SELECT p.* FROM acquisition_prospects p WHERE p.sector=? AND p.source_type='public_business_source' AND p.status NOT IN ('disqualified','converted') AND p.contact_suppressed=0 AND p.contact_email IS NOT NULL AND p.contact_basis<>'none' AND (p.campaign_id IS NULL OR p.campaign_id=?) AND p.crm_person_id IS NULL AND p.crm_opportunity_id IS NULL AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=p.id) ORDER BY p.source_checked_at DESC,p.created_at ASC LIMIT 80").bind(a.sector,a.campaign_id).all();
  for(const p of candidates.results||[]){
   if(created>=5||policyCreated>=budget)break;
   reviewed++;
   if(!goodEmail(p.contact_email)||!evaluateOutreachEligibility(p,campaign,now).eligible){held++;continue;}
   const [person,prior,events,mailHistory,duplicate]=await Promise.all([
    db.prepare("SELECT 1 FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1").bind(p.contact_email).first(),
    db.prepare("SELECT 1 FROM acquisition_outreach_deliveries x JOIN acquisition_prospects t ON t.id=x.prospect_id WHERE lower(t.contact_email)=lower(?) LIMIT 1").bind(p.contact_email).first(),
    db.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','message_sent') LIMIT 1").bind(p.id).first(),
    db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=lower(?) OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) x WHERE lower(json_extract(x.value,'$.mail_address'))=lower(?))) LIMIT 1").bind(p.contact_email,p.contact_email).first(),
    db.prepare("SELECT 1 FROM acquisition_outreach_drafts d JOIN acquisition_prospects q ON q.id=d.prospect_id WHERE lower(q.contact_email)=lower(?) LIMIT 1").bind(p.contact_email).first()
   ]);
   if(person||prior||events||mailHistory||duplicate){held++;continue;}
   const why=await db.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=? AND event_type='research_logged' AND json_valid(details_json)=1 AND json_extract(details_json,'$.kind')='checked_outreach_reason_v1' ORDER BY rowid DESC LIMIT 1").bind(p.id).first();
   if(!why){held++;continue;}
   let reason;try{reason=usableSavedWhy(JSON.parse(why.details_json),p,now);}catch{}
   if(!reason){held++;continue;}
   const tokenBytes=crypto.getRandomValues(new Uint8Array(32));
   const token=btoa(String.fromCharCode(...tokenBytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
   const unsub="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+token;
   let copy;try{
    const rendered=renderCampaignMessage(campaign,p,reason.fact,unsub);
    copy=rendered?{...rendered,quality:{standard:a.template_version}}:
     createPersonalizedDraft({...p,outreach_why_fact:reason.fact},campaign,unsub);
   }catch{held++;continue;}
   if(copy.quality?.standard!==a.template_version){held++;continue;}
   const body=withApprovedEmailSignature(copy.body);
   if(body.length>8000||!body.includes(unsub)){held++;continue;}
   const draftId=crypto.randomUUID(),bodySha=await hash(body);
   const snap=JSON.stringify({...evaluateOutreachEligibility(p,campaign,now),owner_approval_pending:false,approved_campaign_policy:a.campaign_id,
    template_version:a.template_version,source_specific_reason:reason.fact,send_requires_live_recheck:true,
    ...(campaignMessage(campaign)?{email_message_revision:copy.revision}: {})});
   const writes=await db.batch([
    db.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES(?,?)").bind(await hash(token),p.id),
    db.prepare("INSERT OR IGNORE INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by) VALUES(?,?,?,'email',?,?,?,'review_ready',?,?,?)").bind(draftId,p.id,a.campaign_id,copy.subject,body,snap,bodySha,"policy-draft:"+a.campaign_id+":"+p.id,"system:campaign-autopilot"),
    db.prepare("INSERT OR IGNORE INTO acquisition_events(id,prospect_id,campaign_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by) SELECT ?,prospect_id,campaign_id,'draft_prepared','owner_reported',?,?,?,'system:campaign-autopilot' FROM acquisition_outreach_drafts WHERE id=? AND status='review_ready'").bind(crypto.randomUUID(),draftId,JSON.stringify({review_action:"campaign_policy_auto_release",body_sha256:bodySha,policy_campaign_id:a.campaign_id,template_version:a.template_version,not_a_provider_send:true}),"draft-release:"+draftId,draftId),
    db.prepare("UPDATE acquisition_prospects SET campaign_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id IS NULL AND contact_suppressed=0").bind(a.campaign_id,p.id)
   ]);
   if(Number(writes[1]?.meta?.changes||0)===1&&Number(writes[2]?.meta?.changes||0)===1){created++;policyCreated++;}
  }
 }
 return {status:"campaign_policy_replenishment",created,held,reviewed,marketing_sent:0};
}