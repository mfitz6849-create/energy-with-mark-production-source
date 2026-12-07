// Exact owner-approved SQL only. Each migration is a D1 transactional batch.
import {PRODUCTION_RELEASE_SQL} from "./production-reviewed-migrations.mjs";
export const FIRST_PENDING=16;
export const LAST_APPROVED=29;
export const RELEASE_CONFIRMATION="APPLY APPROVED PRODUCTION MIGRATION";
export const APPROVED_BASELINE=Object.freeze([
 "0001_initial.sql","0002_anonymous_calculator_events.sql",
 "0003_detailed_calculator_events.sql","0004_calculator_quality_events.sql",
 "0005_contact_and_marketing_preferences.sql","0006_customer_progress.sql",
 "0007_bill_documents.sql","0008_lark_mail_connection.sql",
 "0009_properties.sql","0010_enquiry_calculator_snapshot.sql",
 "0011_lark_mail_messages.sql","0012_opportunity_properties.sql",
 "0013_legacy_business_records.sql","0014_lark_mail_folder_sync_state.sql",
 "0015_proposal_delivery.sql","0016_assessment_reports.sql"
]);
// Recognise the exact extension observed in the Production D1 ledger.
// The executable owner-reviewed SQL remains limited to 0017–0029.
export const POST_RELEASE_MIGRATIONS=Object.freeze([
 "0030_campaign_approval_queue_indexes.sql",
 "0031_campaign_approval_limits.sql",
 "0032_owner_business_research_intake.sql",
 "0033_mailbox_triage_owner_mail.sql",
 "0034_customer_proposal_presentation.sql",
 "0035_acquisition_engagement_tracking.sql",
 "0036_social_native_schedule_receipts.sql",
 "0037_d1_daily_row_read_hotpath_indexes.sql"
]);
export const ALL_NAMES=Object.freeze([...APPROVED_BASELINE,...PRODUCTION_RELEASE_SQL.map(x=>x.name),...POST_RELEASE_MIGRATIONS]);
const SQL_COUNTS=Object.freeze([12,3,2,4,2,5,9,19,8,2,2,2,2]);
export function splitApprovedSql(source){
 if(typeof source!=="string"||source.length>95000||!source.trim())throw Error("SQL source invalid");
 const statements=[];let buffer="",quote=null,lineComment=false,blockComment=false;
 for(let i=0;i<source.length;i++){
  const c=source[i],n=source[i+1];
  if(lineComment){if(c==="\n"){lineComment=false;buffer+="\n"}continue}
  if(blockComment){if(c==="*"&&n==="/"){blockComment=false;i++}continue}
  if(quote){
   buffer+=c;
   if(c===quote){if(n===quote){buffer+=n;i++}else quote=null}
   continue;
  }
  if(c==="'"||c==='"'){quote=c;buffer+=c;continue}
  if(c==="-"&&n==="-"){lineComment=true;i++;continue}
  if(c==="/"&&n==="*"){blockComment=true;i++;continue}
  if(c===";"){
   const chunk=buffer.trim();
   if(/^CREATE\s+TRIGGER\b/i.test(chunk)&&!/\bEND\s*$/i.test(chunk)){buffer+=";";continue}
   if(chunk)statements.push(chunk);
   buffer="";
   continue;
  }
  buffer+=c;
 }
 if(buffer.trim()||quote||blockComment)throw Error("Unterminated approved SQL");
 return statements;
}
export async function verifiedSqlPlan(index,digest=crypto.subtle.digest.bind(crypto.subtle)){
 if(!Number.isInteger(index)||index<FIRST_PENDING||index>=LAST_APPROVED)throw Error("Migration index refused");
 const entry=PRODUCTION_RELEASE_SQL[index-FIRST_PENDING];
 const bytes=new TextEncoder().encode(entry.sql);
 const prefix=new TextEncoder().encode("blob "+bytes.length+"\0");
 const payload=new Uint8Array(prefix.length+bytes.length);
 payload.set(prefix);payload.set(bytes,prefix.length);
 const hash=new Uint8Array(await digest("SHA-1",payload));
 const actual=Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("");
 if(actual!==entry.source_sha)throw Error("Approved SQL Git blob hash mismatch");
 const statements=splitApprovedSql(entry.sql);
 if(statements.length!==SQL_COUNTS[index-FIRST_PENDING])throw Error("Reviewed SQL statement count changed");
 return {name:entry.name,index,statements,blob:entry.source_sha};
}
export function inspectOrderedHistory(names){
 if(!Array.isArray(names)||names.length<FIRST_PENDING||names.length>ALL_NAMES.length||
    names.some((x,i)=>x!==ALL_NAMES[i]))return {ready:false,reason:"migration_history_diverged"};
 return {ready:true,applied:names.length,next:names.length<LAST_APPROVED?ALL_NAMES[names.length]:null,
  completed:names.length>=LAST_APPROVED,
  additional_migrations:names.slice(LAST_APPROVED)};
}

