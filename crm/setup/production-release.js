// Owner-only, read-only Production release inventory display.
// Fail closed if authentication, network, SQL history or inventory are unavailable.
const reportState=document.querySelector("#production-release-state");
const reportDetail=document.querySelector("#production-release-detail");
const reportTables=document.querySelector("#production-release-tables");
const tableList=document.querySelector("#production-release-table-list");
const reportPending=document.querySelector("#production-release-pending");
const pendingList=document.querySelector("#production-release-pending-list");
const reportRisk=document.querySelector("#production-release-risk");
const recoveryPanel=document.querySelector("#production-recovery-point");
const recoveryStatus=document.querySelector("#production-recovery-status");
const recoveryCode=document.querySelector("#production-recovery-bookmark");
const postPanel=document.querySelector("#production-postmigration-panel");
const postState=document.querySelector("#production-postmigration-status");
const postDetail=document.querySelector("#production-postmigration-detail");
const postProblems=document.querySelector("#production-postmigration-problems");
const refresh=document.querySelector("#production-release-refresh");
const safetyPanel=document.querySelector("#production-migration-safety");
const safetyStatus=document.querySelector("#production-migration-safety-status");
const safetySummary=document.querySelector("#production-migration-safety-summary");
const safetyAlerts=document.querySelector("#production-migration-safety-alerts");
const safetyDescriptions=Object.freeze({
  history_not_eligible:"These data checks cannot run against this migration history.",
  aggregate_check_unavailable:"Record checks are unavailable. Do not apply database updates.",
  manual_reconciliation_required:"A record or table issue needs review before any migration.",
  aggregate_checks_clear_backup_required:"The initial record totals agree. A verified backup is still required.",
  index_only_migration_ready:"The only pending update adds two prospect lookup indexes; it does not rewrite customer or bill records."
});
const anomalyDescriptions=Object.freeze({
  migration_history_not_at_expected_baseline:"The migration history is not at the expected starting point.",
  read_only_query_failed:"One or more record checks could not run.",
  unexpected_partial_migration_objects:"Tables from a later migration already exist.",
  unexpected_customer_id_column:"Customer-link changes may already be partly applied.",
  missing_original_bill_triggers:"A bill storage safety rule is missing.",
  orphan_properties:"Some property records do not have a matching person.",
  orphan_opportunity_people:"Some opportunities do not have a matching person.",
  orphan_opportunity_properties:"Some opportunities point to missing properties.",
  bill_file_byte_count_mismatch:"The recorded file sizes do not match the stored file lengths.",
  bill_document_metadata_invalid:"Some bill files have unsupported or invalid stored details.",
  orphan_bill_enquiries:"Some bill files do not match a known enquiry.",
  bill_usage_counter_mismatch:"The bill storage total does not match the saved bill files.",
  index_migration_required_tables_missing:"An index migration table is missing.",
  index_migration_existing_definition_conflict:"An existing index name has a different definition.",
  index_migration_name_conflict:"An index name appears more than once.",
  index_migration_index_missing:"A required index is missing after migration.",
  index_migration_schema_unavailable:"Index definitions could not be read."
});
function renderMigrationSafety(safety){
  clear(safetyAlerts);
  safetyPanel.hidden=false;
  safetyStatus.textContent=safetyDescriptions[safety?.state]||
    "Record safety could not be confirmed.";
  const data=safety?.data;
  if(safety?.state==="index_only_migration_ready"){
    safetySummary.textContent="The next approved update adds only the two required indexes. No customer or bill records are copied or rewritten.";
  }else if(data?.people&&data?.properties&&data?.opportunities&&data?.bills){
    safetySummary.textContent="Recorded people: "+data.people.total+
      ". Properties: "+data.properties.total+
      ". Opportunities: "+data.opportunities.total+
      ". Bill files: "+data.bills.total+
      ". Bill file bytes: "+data.bills.declared_bytes+
      ". This does not verify the files' SHA-256 hashes or create a backup.";
  }else{
    safetySummary.textContent="No customer or bill totals have been verified. Do not run migrations.";
  }
  for(const code of Array.isArray(safety?.anomalies)?safety.anomalies:[]){
    const item=document.createElement("li");
    item.textContent=anomalyDescriptions[code]||"An unexpected database condition needs review.";
    safetyAlerts.appendChild(item);
  }
  if(safety?.state==="aggregate_checks_clear_backup_required"){
    const item=document.createElement("li");
    item.textContent="Before migration: confirm D1 recovery, preserve customer records and check original bill file hashes.";
    safetyAlerts.appendChild(item);
  }
}


const expectedMigrationCount=37;
const notAtExpectedMigrationState="not_at_"+expectedMigrationCount+"_migrations";
const stateDescriptions=Object.freeze({
  unavailable:"Database could not be checked.",
  history_missing:"The database has no recorded migration history.",
  history_unavailable:"The database migration history could not be read.",
  history_diverged:"The migration history does not match the approved release list.",
  migrations_pending:"The database needs more preparation before the full release.",
  objects_missing:"Some expected database tables are missing.",
  history_observed_not_certified:"The expected migration names were found."
});
const shortMigrationName=name=>
  String(name||"").replace(/^\d{4}_/,"").replace(/\.sql$/,"").replace(/_/g," ");

function clear(node){while(node?.firstChild)node.removeChild(node.firstChild)}
function renderReleaseResult(payload){
  clear(tableList);clear(pendingList);
  reportTables.hidden=true;reportPending.hidden=true;reportRisk.hidden=true;
  safetyPanel.hidden=true;
  renderMigrationSafety(payload?.migration_safety);
  const observation=payload?.observation;
  const completeHistory=observation?.state==="history_observed_not_certified" &&
    observation.history?.status==="expected_names_present" &&
    observation.history?.applied_count === expectedMigrationCount &&
    Array.isArray(observation.history?.pending_names) && observation.history.pending_names.length===0;
  if (completeHistory) safetyPanel.hidden=true;
  const post=payload?.post_migration_integrity;
  clear(postProblems);
  postPanel.hidden=false;
  if(post?.state===notAtExpectedMigrationState){
    postState.textContent="Post-migration checks will run when all "+expectedMigrationCount+" updates are recorded.";
    postDetail.textContent="This is not a failed check. The database is still at an earlier stage.";
  }else{
    const descriptions={
      post_migration_checks_clear_release_tests_pending:"All expected tables and key record links passed the initial post-migration checks.",
      post_migration_integrity_blocked:"Database record checks identified problems that need repair.",
      schema_incomplete:"Expected tables or safety triggers are missing.",
      post_migration_check_unavailable:"The post-migration checks could not run."
    };
    postState.textContent=descriptions[post?.state]||"Post-migration status could not be verified.";
    postDetail.textContent="Even after a clean database check, customer and provider release tests are required.";
  }
  for(const problem of Array.isArray(post?.problems)?post.problems:[]){
    const li=document.createElement("li");
    li.textContent=String(problem).replace(/_/g," ");
    postProblems.appendChild(li);
  }
  const recovery=payload?.recovery_bookmark;
  recoveryPanel.hidden=false;
  if(recovery?.state==="primary_session_bookmark_observed" && recovery.bookmark_observed===true){
    recoveryStatus.textContent="A primary database Session bookmark was found. Restore support is not yet independently verified.";
    recoveryCode.textContent="Bookmark value hidden for safety. Retrieve it directly in Cloudflare if recovery is required.";
  }else{
    recoveryStatus.textContent="The database recovery bookmark could not be confirmed. Do not apply migrations.";
    recoveryCode.textContent="";
  }
  const data=payload?.observation;
  if(!data||typeof data!=="object"||typeof data.state!=="string"){
    reportState.textContent="Release check returned an invalid result. No changes were made.";
    reportDetail.textContent="Use the owner CRM sign-in and try again.";
    return;
  }
  reportState.textContent=stateDescriptions[data.state]||"Release status could not be confirmed.";
  const history=data.history||{};
  const applied=Number.isSafeInteger(history.applied_count)?history.applied_count:null;
  const pending=Array.isArray(history.pending_names)?history.pending_names:null;
  reportDetail.textContent=applied===null
    ?"Migration count is unknown. Do not guess or apply updates. The database needs review."
    :data.state==="history_diverged" ? String(applied)+" ledger entries were observed; the approved ordered names do not match. Do not run migrations."
    :String(applied)+" of "+expectedMigrationCount+" approved migration names were recorded. "+
     (pending===null?"Remaining work could not be confirmed.":String(pending.length)+" may still need applying.");
  const tables=data.tables;
  if(tables&&typeof tables==="object"){
    reportTables.hidden=false;
    for(const [name,present] of Object.entries(tables)){
      const item=document.createElement("li");
      item.textContent=shortMigrationName(name)+": "+(present===true?"found":present===false?"not found":"unverified");
      tableList.appendChild(item);
    }
  }
  if(pending?.length){
    reportPending.hidden=false;
    for(const name of pending){
      const item=document.createElement("li");
      item.textContent=shortMigrationName(name);
      pendingList.appendChild(item);
    }
  }
  const critical=Array.isArray(data.critical_data_migrations_pending)?data.critical_data_migrations_pending:[];
  if(critical.length){
    reportRisk.hidden=false;
    reportRisk.textContent="Record safety check needed: the pending customer-link and bill-file updates change existing data. Secure recovery and verify real records before doing these updates.";
  }
  if(data.state==="history_observed_not_certified"){
    reportRisk.hidden=false;
    reportRisk.textContent="Database history alone does not prove the business system is ready. Full application, Worker, customer and provider tests still have to pass.";
  }
}

async function readReleasePreflight(){
  refresh.disabled=true;
  reportState.textContent="Checking the live Production database…";
  reportDetail.textContent="";
  reportTables.hidden=true;reportPending.hidden=true;reportRisk.hidden=true;
  recoveryPanel.hidden=true;
  postPanel.hidden=true;
  safetyPanel.hidden=true;
  recoveryStatus.textContent="";
  recoveryCode.textContent="";
  try{
    const response=await fetch("/api/crm/production-release-preflight",{
      credentials:"same-origin",cache:"no-store",headers:{"accept":"application/json"}
    });
    if(!response.ok)throw Error(response.status===401?
      "Please sign in to the owner CRM first.":"The database check is unavailable. No changes were made.");
    renderReleaseResult(await response.json());
  }catch(error){
    for(const panel of [reportTables,reportPending,reportRisk,recoveryPanel,postPanel,safetyPanel])panel.hidden=true;
    reportState.textContent="Production release check unavailable.";
    reportDetail.textContent=error instanceof Error?error.message:"Please try again after signing in.";
  }finally{refresh.disabled=false;}
}
refresh?.addEventListener("click",readReleasePreflight);
void readReleasePreflight();
