// Read-only, owner-facing Production D1 email-system snapshot.
// No mailbox commands, secrets, message bodies, recipient addresses,
// prospect mutations or provider sends. It is not an activation authority.
import {melbourneDayStartUtc} from "./melbourne-send-day.mjs";

const count=value=>{
 const n=Number(value??0);
 if(!Number.isSafeInteger(n)||n<0)throw Error("mail_status_invalid_count");
 return n;
};

export async function readMailSystemSnapshot(db,now=new Date()){
 if(!db?.prepare)throw Error("mail_status_database_unavailable");
 const checkedAt=now.toISOString();
 // Use exact keys. This response never includes customer identity data.
 const states=await db.prepare(
  "SELECT folder_id,page_token,backfill_complete,updated_at "+
  "FROM lark_mail_folder_sync_state "+
  "WHERE folder_id IN ('IMAP:INBOX','SMTP:AUTH','IMAP:RUN_STATUS') LIMIT 3"
 ).all();
 const byId=new Map((states.results||[]).map(row=>[row.folder_id,row]));
 const inbox=byId.get("IMAP:INBOX");
 const smtp=byId.get("SMTP:AUTH");
 const lastRun=byId.get("IMAP:RUN_STATUS");
 const hold=await db.prepare(
  "SELECT "+
  "COUNT(*) AS total, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 THEN 1 ELSE 0 END),0) AS unresolved, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 AND page_token='missing_internaldate' THEN 1 ELSE 0 END),0) AS missing_date, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 AND page_token LIKE 'oversize:%' THEN 1 ELSE 0 END),0) AS oversized, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 AND page_token LIKE 'oversize:%:header_triaged_%' THEN 1 ELSE 0 END),0) AS header_triaged, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 AND page_token LIKE 'oversize:%:header_unavailable' THEN 1 ELSE 0 END),0) AS header_unavailable, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 AND page_token LIKE 'oversize:%:body_unavailable' THEN 1 ELSE 0 END),0) AS body_unavailable, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=1 AND page_token='reconciled_oversize' THEN 1 ELSE 0 END),0) AS recovered_oversize, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 AND page_token LIKE 'oversize:%:header_triaged_possible_bounce' THEN 1 ELSE 0 END),0) AS possible_bounce, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=0 AND page_token LIKE 'oversize:%:header_triaged_possible_optout' THEN 1 ELSE 0 END),0) AS possible_optout, "+
  "COALESCE(SUM(CASE WHEN backfill_complete=1 THEN 1 ELSE 0 END),0) AS resolved "+
  "FROM lark_mail_folder_sync_state WHERE folder_id LIKE 'IMAP:HOLD:%'"
 ).first();
 // Aggregate exception codes only. Never disclose a message UID, sender,
 // subject or MIME header to the browser or copied ChatGPT report.
 const reviewRows=await db.prepare(
  "SELECT page_token,COUNT(*) AS total FROM lark_mail_folder_sync_state "+
  "WHERE folder_id LIKE 'IMAP:HOLD:%' AND backfill_complete=0 AND page_token LIKE 'review:%' "+
  "GROUP BY page_token ORDER BY total DESC LIMIT 8"
 ).all();
 const reviewCodes=(reviewRows.results||[])
  .filter(row=>/^review:imap_[a-z_]{3,70}$/.test(String(row.page_token||"")))
  .map(row=>({reason:String(row.page_token),count:count(row.total)}));
 const since=melbourneDayStartUtc(now);
 const sends=await db.prepare(
  "SELECT COUNT(*) AS attempts, "+
  "COALESCE(SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END),0) AS accepted, "+
  "COALESCE(SUM(CASE WHEN status='sending' THEN 1 ELSE 0 END),0) AS sending, "+
  "COALESCE(SUM(CASE WHEN status='uncertain' THEN 1 ELSE 0 END),0) AS uncertain "+
  "FROM acquisition_outreach_deliveries "+
  "WHERE status IN ('sent','sending','uncertain') AND datetime(created_at)>=datetime(?)"
 ).bind(since).first();
 const unresolved=count(hold?.unresolved),missingDate=count(hold?.missing_date),
  oversized=count(hold?.oversized),resolved=count(hold?.resolved);
 const other=unresolved-missingDate-oversized;
 if(other<0)throw Error("mail_status_hold_accounting_invalid");
 const scanned=inbox?.page_token&&/^\d+:\d+$/.test(String(inbox.page_token))?
  String(inbox.page_token):null;
 // The latest IMAP search result is not stored here: never infer remaining.
 const backfillComplete=Number(inbox?.backfill_complete)===1;
 const timestamp=String(inbox?.updated_at||"");
 const stampUtc=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(timestamp)?
  timestamp.replace(" ","T")+"Z":null;
 const age=stampUtc?now.getTime()-Date.parse(stampUtc):NaN;
 return {
  schema:"ewm-owner-mail-readback-v1",
  evidence_class:"authenticated_owner_read_only_d1_aggregate",
  checked_at:checkedAt,
  inbox:{
   checkpoint:scanned,
   checkpoint_updated_at_utc:stampUtc,
   checkpoint_age_minutes:Number.isFinite(age)&&age>=0?
    Math.floor(age/60000):null,
   backfill_complete:backfillComplete,
   remaining_unverified:true
  },
  holds:{unresolved,missing_date:missingDate,oversized,other,resolved,
   header_triaged:count(hold?.header_triaged),
   header_unavailable:count(hold?.header_unavailable),
   body_unavailable:count(hold?.body_unavailable),
   recovered_oversize:count(hold?.recovered_oversize),
   possible_bounce:count(hold?.possible_bounce),
   possible_optout:count(hold?.possible_optout),
   review_codes:reviewCodes},
  last_imap_run:{
   status:/^(?:ok|error):[a-z0-9_]{3,80}$/.test(String(lastRun?.page_token||""))?
    String(lastRun.page_token):null,
   recorded_at_utc:/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(lastRun?.updated_at||""))?
    String(lastRun.updated_at).replace(" ","T")+"Z":null
  },
  smtp_auth:{
   confirmed:smtp?.page_token==="tls_auth_ok"&&Number(smtp.backfill_complete)===1,
   last_recorded_at_utc:typeof smtp?.updated_at==="string"?smtp.updated_at:null,
   test_email_delivery_confirmed:false
  },
  melbourne_today:{
   since_utc:since,attempts:count(sends?.attempts),
   provider_accepted_not_delivered:count(sends?.accepted),
   sending:count(sends?.sending),uncertain:count(sends?.uncertain)
  },
  // Worker secret and current live rollout configuration are unavailable to
  // a Pages D1 query. Never certify or release the separate sending gates.
  outbound_release:"not_verified_by_this_readback",
  inbound_ready:backfillComplete&&unresolved===0,
  customer_email_sent_by_this_endpoint:0
 };
}
