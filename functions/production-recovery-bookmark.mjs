// Read-only Cloudflare D1 primary Session bookmark inspection.
// A Session bookmark is not proof that Time Travel restore has been tested.
// No database writes, customer-row reads, API tokens, or backup exports.
const COUNT_SQL = "SELECT COUNT(*) AS total FROM d1_migrations";
const LAST_SQL = "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1";
const BOOKMARK_RE = /^[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{32}$/i;
const unseen = state => ({
  state, bookmark:null, scope:"read_only_primary_d1_session",
  restore_tested:false, database_backend_verified:false
});
const eligibleHistory=observation=>{
 const applied=observation?.history?.applied_count;
 const latest=observation?.history?.latest;
 const pending=observation?.history?.pending_names;
 if(observation?.state==="migrations_pending"&&applied===16&&
    latest==="0016_assessment_reports.sql"&&Array.isArray(pending))return true;
 if(observation?.state==="migrations_pending"&&applied===27&&
    latest==="0027_lark_mail_review_decisions.sql"&&Array.isArray(pending)&&
    pending.length===1&&pending[0]==="0028_acquisition_sector_summary_indexes.sql")return true;
 if(observation?.state==="migrations_pending"&&applied===28&&
    latest==="0028_acquisition_sector_summary_indexes.sql"&&Array.isArray(pending)&&
    pending.length===1&&pending[0]==="0029_acquisition_inbox_reply_indexes.sql")return true;
 if(["history_observed_not_certified","objects_missing"].includes(observation?.state)&&
    applied===28&&latest==="0028_acquisition_sector_summary_indexes.sql"&&
    Array.isArray(pending)&&pending.length===0)return true;
 if(["history_observed_not_certified","objects_missing"].includes(observation?.state)&&
    applied===29&&latest==="0029_acquisition_inbox_reply_indexes.sql"&&
    Array.isArray(pending)&&pending.length===0)return true;
 return false;
};
export async function inspectD1RecoveryBookmark(db,observation){
 if(!eligibleHistory(observation))return unseen("history_not_eligible");
 if(typeof db?.withSession!=="function")return unseen("sessions_api_unavailable");
 try{
  const session=db.withSession("first-primary");
  if(!session||typeof session.getBookmark!=="function")return unseen("sessions_api_unavailable");
  const row=await session.prepare(COUNT_SQL).first();
  const last=await session.prepare(LAST_SQL).first();
  const expectedCount=observation.history.applied_count;
  const expectedLatest=observation.history.latest;
  const count=typeof row?.total==="string"&&/^\d+$/.test(row.total)?Number(row.total):row?.total;
  if(count!==expectedCount||last?.name!==expectedLatest)
   return unseen("history_changed_during_check");
  const bookmark=session.getBookmark();
  if(typeof bookmark!=="string"||!BOOKMARK_RE.test(bookmark))
   return unseen("session_bookmark_missing");
  return {
   state:"primary_session_bookmark_observed",bookmark_observed:true,bookmark:null,
   scope:"read_only_primary_d1_session",observed_migrations:expectedCount,
   restore_tested:false,database_backend_verified:false,
   note:"A primary D1 Session bookmark was observed but its value is intentionally withheld from the web response. Confirm Cloudflare Time Travel eligibility and retrieve any recovery bookmark directly in the authorised Cloudflare account."
  };
 }catch{
  return unseen("bookmark_query_unavailable");
 }
}
