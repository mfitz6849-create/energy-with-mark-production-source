import {validateRecipientWhyFact} from "../../../functions/acquisition-why-policy.mjs";

/** Six official-page, source-scoped work recipients assessed on 2 Nov.
 * Research and publication relevance are not approval to send.
 */
import {OBSERVATION_SEED,loadProtectedSeed} from "./private-research-seeds.mjs";

const checkedDay="2026-11-02";
const checkedInstant="2026-11-01T13:00:00.000Z";
// These six fixed-source records are not a continuous prospecting feed. Only
// revisit unresolved seed entries during the 11am Melbourne hour each day.
export function shouldRunFirstSixConsentSeed(now=new Date()){
 if(!(now instanceof Date)||!Number.isFinite(now.getTime()))return false;
 return Number(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",hour:"2-digit",hourCycle:"h23"}).format(now))===11;
}
export async function runFirstSixConsentSeed(env){
 if(!env?.DB)return {status:"database_unavailable"};
 const source=await loadProtectedSeed(env.EWM_MEDIA,OBSERVATION_SEED);
 if(!source||source.source_checked_on!==checkedDay)return {status:"source_unavailable",marketing_sent:0};
 const firstSix=source.rows;
 if(new Set(firstSix.map(x=>x.email)).size!==6||new Set(firstSix.map(x=>x.key)).size!==6)return {status:"source_unavailable",marketing_sent:0};
 const db=env.DB;
 let created=0,advanced=0,facts=0,held=0,already=0;
 for(const row of firstSix){
  if(!validateRecipientWhyFact(row.fact).ok){held++;continue;}
  try{
   const observationKey="first-party-observation:20261102:"+row.key;
   const recorded=await db.prepare("SELECT 1 AS found FROM acquisition_events WHERE idempotency_key=? LIMIT 1")
    .bind(observationKey).first();
   if(recorded){already++;continue;}
   const match=await db.prepare("SELECT * FROM acquisition_prospects WHERE lower(contact_email)=? OR lower(organization_name)=? OR (lower(website_url) LIKE ?) ORDER BY CASE WHEN lower(contact_email)=? THEN 0 WHEN lower(organization_name)=? THEN 1 ELSE 2 END LIMIT 1")
    .bind(row.email,row.organisation.toLowerCase(),"%"+new URL(row.url).hostname.replace(/^www\./,"")+"%",row.email,row.organisation.toLowerCase()).first();
   if(match&&(Number(match.contact_suppressed)===1||["disqualified","converted"].includes(match.status)||match.crm_person_id||match.crm_opportunity_id||match.campaign_id)){held++;continue;}
   if(match&&match.contact_email&&String(match.contact_email).toLowerCase()!==row.email){held++;continue;}
   const [person,suppressed]=await Promise.all([
    db.prepare("SELECT 1 FROM people WHERE lower(email)=? AND do_not_contact=1 LIMIT 1").bind(row.email).first(),
    match?db.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','bounce','provider_blocked') LIMIT 1").bind(match.id).first():Promise.resolve(null)
   ]);
   if(person||suppressed){held++;continue;}
   let prospectId=match?.id;
   const evidence="Source-scoped first-party publication reviewed 2 Nov 2026; the public work email is published alongside "+row.role+". No refusal of unsolicited commercial messages was visible alongside that address. Only a short, relevant energy operating-cost review is contemplated.";
   if(!prospectId){
    prospectId=crypto.randomUUID();
    const ins=await db.prepare("INSERT OR IGNORE INTO acquisition_prospects(id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,contact_basis_checked_at,contact_address_source_url,contact_expectation_evidence,status,idempotency_key,created_by) VALUES (?,?,?,?,?,?,?,?, 'public_business_source',?,?,?, '', 'verified_business_relevance',?,?,?,?, 'researched',?, 'system:source_scoped_publication_review')")
     .bind(prospectId,row.organisation,row.person||null,row.email,row.role,row.url,row.sector,row.state,row.url,checkedInstant,row.fact,evidence,new Date().toISOString(),row.url,row.relevance,"source-scoped-six:"+row.key).run();
    if(Number(ins.meta?.changes||0)!==1){held++;continue;}
    created++;
   }else if(match.contact_basis==="none"){
    const change=await db.prepare("UPDATE acquisition_prospects SET contact_email=?, contact_name=COALESCE(NULLIF(contact_name,''),?),contact_role=?,contact_address_source_url=?,contact_expectation_evidence=?,contact_evidence=?,contact_basis='verified_business_relevance',contact_basis_checked_at=?,source_checked_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND contact_basis='none' AND contact_suppressed=0 AND (contact_email IS NULL OR lower(contact_email)=?)")
     .bind(row.email,row.person||null,row.role,row.url,row.relevance,evidence,new Date().toISOString(),checkedInstant,prospectId,row.email).run();
    if(Number(change.meta?.changes||0)!==1){held++;continue;}
    advanced++;
   }else if(match.contact_basis==="verified_business_relevance"){
    // Recover only this exact six-contact seed's originally stored future UTC date.
    // A 2 Nov local-day source check is 1 Nov 13:00Z, not 2 Nov 00:00Z.
    await db.prepare("UPDATE acquisition_prospects SET source_checked_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND source_checked_at=? AND lower(contact_email)=?")
      .bind(checkedInstant,prospectId,checkedDay,row.email).run();
    already++;
   }else{held++;continue;}
   // Keep the original verified_facts untouched for existing businesses.
   // A public-page observation is separately recorded as agent-checked research.
   const details=JSON.stringify({kind:"checked_outreach_reason_v1",research_only:true,owner_checked:false,
    automation_source_verified:true,source_verification_method:"official_webpage",marketing_permission_granted:false,
    fact:row.fact,source_url:row.url,source_checked_on:checkedDay,contact_source_role:row.role,
    provenance:"Official organisation page reviewed 2 Nov 2026"});
   const event=await db.prepare("INSERT OR IGNORE INTO acquisition_events(id,prospect_id,event_type,source_reference,details_json,idempotency_key,created_by) VALUES(?,?,'research_logged',?,?,?,'system:checked_first_party_observation')")
    .bind(crypto.randomUUID(),prospectId,row.url,details,observationKey).run();
   if(Number(event.meta?.changes||0)===1)facts++;
  }catch(error){
   const diagnostic=String(error instanceof Error?error.message:"").trim().toLowerCase();
   const safeCode=/(?:daily\s+read|rows?\s+read|read\s+limit|too many rows|quota.*read|read.*quota)/.test(diagnostic)?"d1_daily_read_limit":
    /database is locked|sqlite_busy/.test(diagnostic)?"d1_busy":
    /no such table/.test(diagnostic)?"d1_missing_table":
    /no such column/.test(diagnostic)?"d1_missing_column":
    /^[a-z0-9]+(?:_[a-z0-9]+){1,8}$/.test(diagnostic)?diagnostic.slice(0,48):"unclassified_infrastructure_error";
   console.error("ewm_source_scoped_seed_held",row.key,safeCode);
   held++;
  }
 }
 return {status:"completed",source_scoped:6,created,advanced,already,facts,held,marketing_sent:0};
}
