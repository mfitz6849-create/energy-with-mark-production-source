import {rankEwmOpportunity} from "../../../functions/native-expert-strategy.mjs";
import {evaluateOutreachEligibility,createPersonalizedDraft} from "../../../functions/acquisition-policy.mjs";
import {usableSavedWhy} from "../../../functions/acquisition-why-policy.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,"0")).join("");
const goodEmail=x=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(x||""));
const asNumber=v=>Math.max(0,Number(v||0));
export async function prepareFirstCampaignSamples(env,now=new Date()){
 const db=env?.DB;
 if(!db)return {status:"no_database",prepared:0};
 const folder=await db.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='SENT'").first();
 if(Number(folder?.backfill_complete)!==1)return {status:"sent_history_pending",prepared:0};
 const [held,policy]=await Promise.all([
  db.prepare("SELECT COUNT(*) n FROM acquisition_outreach_drafts d JOIN acquisition_campaigns c ON c.id=d.campaign_id WHERE c.status='active' AND c.channel='email' AND d.status IN ('held','review_ready') AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id)").first(),
  db.prepare("SELECT COUNT(*) n FROM ewm_campaign_autopilot WHERE status='active'").first()
 ]);
 if(asNumber(policy?.n))return {status:"approved_campaign_already_in_progress",prepared:0};
 const paused=await db.prepare("SELECT COUNT(*) n FROM ewm_campaign_autopilot WHERE status='paused'").first();
 if(asNumber(paused?.n))return {status:"paused_campaign_exception_requires_review",prepared:0};
 if(asNumber(held?.n)>=1)return {status:"owner_first_samples_already_prepared",prepared:0};
 const existing=await db.prepare("SELECT * FROM acquisition_campaigns WHERE channel='email' AND status='active' ORDER BY created_at ASC LIMIT 1").first();
 if(existing){
  const prior=await db.prepare("SELECT 1 FROM acquisition_outreach_deliveries WHERE campaign_id=? LIMIT 1").bind(existing.id).first();
  if(prior)return {status:"existing_campaign_already_contacted_people",prepared:0};
 }
 const bySector=await db.prepare("SELECT sector,COUNT(*) prospects,SUM(CASE WHEN contact_email IS NOT NULL THEN 1 ELSE 0 END) emails,SUM(CASE WHEN contact_basis<>'none' THEN 1 ELSE 0 END) consent_supported FROM acquisition_prospects WHERE contact_suppressed=0 AND status NOT IN ('disqualified','converted') AND source_type='public_business_source' GROUP BY sector").all();
 const ranked=rankEwmOpportunity((bySector.results||[]).map(x=>({...x,replies:0})));
 const options=ranked.ranked.filter(x=>x.consent_supported>=1);
 if(!options.length)return {status:"more_source_backed_research_needed",prepared:0};
 const candidates=[];
 let chosenSector=null;
 for(const sector of options){
  const possible=await db.prepare("SELECT p.* FROM acquisition_prospects p WHERE p.sector=? AND p.source_type='public_business_source' AND p.contact_suppressed=0 AND p.contact_email IS NOT NULL AND p.contact_basis<>'none' AND p.crm_person_id IS NULL AND p.crm_opportunity_id IS NULL AND p.status NOT IN ('disqualified','converted') AND (p.campaign_id IS NULL OR p.campaign_id=?) AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=p.id) ORDER BY p.source_checked_at DESC,p.created_at ASC LIMIT 40").bind(sector.sector,existing?.id||"").all();
  const used=new Set();
  for(const p of possible.results||[]){
   if(candidates.length>=3)break;
   const email=String(p.contact_email||"").toLowerCase();
   if(!goodEmail(email)||used.has(email))continue;
   const proposal=existing||{id:crypto.randomUUID(),channel:"email",status:"active",objective:"Offer a free practical review of energy costs, solar and batteries",cta_url:"https://energywithmark.com.au/"};
   if(!evaluateOutreachEligibility(p,proposal,now).eligible)continue;
   const [person,mail,history,events]=await Promise.all([
    db.prepare("SELECT 1 FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1").bind(email).first(),
    db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=lower(?) OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) j WHERE lower(json_extract(j.value,'$.mail_address'))=lower(?))) LIMIT 1").bind(email,email).first(),
    db.prepare("SELECT 1 FROM acquisition_outreach_deliveries x JOIN acquisition_prospects q ON q.id=x.prospect_id WHERE lower(q.contact_email)=lower(?) LIMIT 1").bind(email).first(),
    db.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','message_sent') LIMIT 1").bind(p.id).first()
   ]);
   if(person||mail||history||events)continue;
   const info=await db.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=? AND event_type='research_logged' AND json_valid(details_json)=1 AND json_extract(details_json,'$.kind')='checked_outreach_reason_v1' ORDER BY rowid DESC LIMIT 1").bind(p.id).first();
   if(!info)continue;
   let reason;try{reason=usableSavedWhy(JSON.parse(info.details_json),p,now)}catch{}
   if(!reason)continue;
   try{
    const sampleUnsub="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+"A".repeat(43);
    createPersonalizedDraft({...p,outreach_why_fact:reason.fact},proposal,sampleUnsub);
   }catch{continue}
   candidates.push({p,reason:reason.fact,prospectiveCampaign:proposal});used.add(email);
  }
  if(candidates.length>=1){chosenSector=sector.sector;break;}
  candidates.length=0;
 }
 if(candidates.length<1)return {status:"not_enough_new_eligible_work_contacts",prepared:0};
 let campaign=existing;
 if(!campaign){
  const planned=candidates[0].prospectiveCampaign;
  const display=chosenSector==="club"?"Sporting clubs":chosenSector==="industrial"?"Manufacturing":"Business energy";
  const month=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",month:"long",year:"numeric"}).format(now);
  const insert=await db.prepare("INSERT OR IGNORE INTO acquisition_campaigns(id,name,audience,channel,objective,cta_url,status,created_by) VALUES(?,?,?,'email',?,?,'active','system:native-business-manager')")
   .bind(planned.id,display+" — free energy review — "+month,"Australian "+display.toLowerCase()+" with verified role contacts",planned.objective,planned.cta_url).run();
  if(asNumber(insert?.meta?.changes)!==1)return {status:"campaign_creation_not_confirmed",prepared:0};
  campaign={...planned,id:planned.id};
 }
 let prepared=0;
 for(const {p,reason} of candidates){
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  const token=btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
  const unsub="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+token;
  let copy;try{copy=createPersonalizedDraft({...p,outreach_why_fact:reason},campaign,unsub)}catch{continue}
  const body=withApprovedEmailSignature(copy.body);
  if(body.length>8000||!body.includes(unsub))continue;
  const draftId=crypto.randomUUID(),bodyHash=await sha(body);
  const writes=await db.batch([
   db.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES(?,?)").bind(await sha(token),p.id),
   db.prepare("INSERT OR IGNORE INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by) VALUES(?,?,?,'email',?,?,?,'held',?,?,?)")
    .bind(draftId,p.id,campaign.id,copy.subject,body,JSON.stringify({...evaluateOutreachEligibility(p,campaign,now),owner_approval_pending:true,prepared_not_authorised_to_send:true,personalisation_quality:copy.quality,source_specific_reason:reason}),bodyHash,"native-first-sample:"+p.id+":"+campaign.id,"system:native-business-manager"),
   db.prepare("UPDATE acquisition_prospects SET campaign_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id IS NULL AND contact_suppressed=0").bind(campaign.id,p.id)
  ]);
  if(asNumber(writes[1]?.meta?.changes)===1)prepared++;
 }
 if(prepared>=1){
  // Today receives exactly one campaign decision, rather than per-recipient jobs.
  try{
   await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,evidence_json) VALUES(?,'business_manager',?,?,'waiting_owner',1,'/crm/acquisition/#view=campaigns','campaign_approval',?,?)")
    .bind(crypto.randomUUID(),"Review first "+chosenSector+" campaign emails",
     prepared+" verified-source first messages are ready. Review the exact emails, then approve this industry campaign once to continue within its limits.",
     "campaign-review:"+campaign.id,JSON.stringify({initial_samples:prepared,source:"native_qualified_research",automatically_sent:false})).run();
  }catch{ /* The original held drafts remain available in the acquisition CRM. */ }
 }
 return {status:prepared>=1?"owner_samples_ready":"partial_samples_held",prepared,campaign_id:campaign.id,
   sector:chosenSector,marketing_sent:0,owner_decision_required:true};
}