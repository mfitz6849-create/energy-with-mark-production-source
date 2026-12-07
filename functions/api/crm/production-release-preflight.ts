import { requireOwner, type Env } from "../../_auth";
import { observeProductionReleaseInventory } from "../../production-release-preflight.mjs";
import { inspectMigrationSafety } from "../../production-migration-safety.mjs";
import { inspectD1RecoveryBookmark } from "../../production-recovery-bookmark.mjs";
import { inspectPostMigrationIntegrity } from "../../production-postmigration-integrity.mjs";
import { isIndexOnlyMigration,inspectIndexOnlySchema } from "../../index-only-migration-policy.mjs";
import { isInboxReplyIndexMigration,inspectInboxReplyIndexSchema } from "../../inbox-reply-index-migration-policy.mjs";
const INDEX_SCHEMA_SQL="SELECT type,name,tbl_name,sql FROM sqlite_master WHERE "+
  "(type='table' AND name IN ('acquisition_prospects','acquisition_events')) OR "+
  "(type='index' AND name IN ('acquisition_prospects_sector_summary_idx','acquisition_events_prospect_type_idx'))";
const REPLY_SCHEMA_SQL="SELECT type,name,tbl_name,sql FROM sqlite_master WHERE "+
  "(type='table' AND name IN ('acquisition_prospects','acquisition_outreach_deliveries','acquisition_events')) OR "+
  "(type='index' AND name IN ('acquisition_prospects_contact_email_lower_idx','acquisition_outreach_sent_prospect_idx','acquisition_prospects_sector_summary_idx','acquisition_events_prospect_type_idx'))";
const json=(body:unknown,status=200)=>Response.json(body,{
 status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}
});
// Only the genuine signed owner, on the canonical Production hostname.
// Explicitly read-only: this route cannot run migrations, send or activate services.
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
  if (new URL(request.url).hostname.toLowerCase()!=="energywithmark.com.au" ||
      !(await requireOwner(request,env))) return json({error:"Owner access required."},401);
  try {
    const observation=await observeProductionReleaseInventory(env.DB);
    let migration_safety=await inspectMigrationSafety(env.DB,observation);
    const nextState={ready:observation.state==="migrations_pending",
      applied:observation.history?.applied_count,next:observation.history?.pending_names?.[0]};
    if(isIndexOnlyMigration(nextState)){
      const metadata=await env.DB.prepare(INDEX_SCHEMA_SQL).all();
      const indexCheck=inspectIndexOnlySchema(metadata.results);
      migration_safety={
        state:indexCheck.ready?"index_only_migration_ready":"manual_reconciliation_required",
        scope:"read_only_index_metadata_only",release_authorized:false,backup_verified:false,
        restore_bookmark_verified:false,bill_sha256_bytes_independently_verified:false,
        anomalies:indexCheck.ready?[]:[indexCheck.reason||"index_migration_schema_unavailable"]
      };
    }
    if(isInboxReplyIndexMigration(nextState)){
      const metadata=await env.DB.prepare(REPLY_SCHEMA_SQL).all();
      // Confirm migration 0028 really installed its two indexes before
      // permitting additive migration 0029 on a populated Production CRM.
      const prior=inspectIndexOnlySchema(metadata.results,true);
      const reply=inspectInboxReplyIndexSchema(metadata.results);
      const ready=prior.ready&&reply.ready;
      migration_safety={
        state:ready?"index_only_migration_ready":"manual_reconciliation_required",
        scope:"read_only_index_metadata_only",release_authorized:false,backup_verified:false,
        restore_bookmark_verified:false,bill_sha256_bytes_independently_verified:false,
        anomalies:ready?[]:[prior.ready?reply.reason:prior.reason]
      };
    }
    const recovery_bookmark=await inspectD1RecoveryBookmark(env.DB,observation);
    const post_migration_integrity=await inspectPostMigrationIntegrity(env.DB,observation);
    return json({
      service:"energy-with-mark",
      report:"production_release_preflight",
      marker:"ewm-production-preflight-20261029-v6",
      checked_at:new Date().toISOString(),
      observation,
      migration_safety,
      recovery_bookmark,
      post_migration_integrity,
      restrictions:{
        release_certified:false,
        no_migration_execution:true,
        no_personal_data_returned:true,
        no_customer_records_modified:true,
        aggregate_counts_do_not_verify_bill_sha256:true,
        no_outbound_send_or_activation:true,
        record_backup_and_integrity_verification_required:true,
        worker_branch_and_provider_checks_still_required:true
      }
    },observation.state==="unavailable"||observation.state==="history_unavailable"?503:200);
  }catch{
    return json({error:"Release inventory unavailable. No database changes were attempted."},503);
  }
};
