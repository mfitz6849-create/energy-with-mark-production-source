import { PREVIEW_DB_UUID, isVerifiedPreviewDatabase } from "./preview-d1-isolation.mjs";

// Exact reviewed D1 migration inventory for the consolidated branch.
export const EXPECTED_PREVIEW_MIGRATIONS = ["0001_initial.sql","0002_anonymous_calculator_events.sql","0003_detailed_calculator_events.sql","0004_calculator_quality_events.sql","0005_contact_and_marketing_preferences.sql","0006_customer_progress.sql","0007_bill_documents.sql","0008_lark_mail_connection.sql","0009_properties.sql","0010_enquiry_calculator_snapshot.sql","0011_lark_mail_messages.sql","0012_opportunity_properties.sql","0013_legacy_business_records.sql","0014_lark_mail_folder_sync_state.sql","0015_proposal_delivery.sql","0016_assessment_reports.sql","0017_acquisition_pipeline.sql","0018_acquisition_evidence_controls.sql","0019_acquisition_outreach_deliveries.sql","0020_acquisition_reengagement_followups.sql","0021_social_content_batches.sql","0022_anonymous_analytics_aggregate.sql","0023_social_content_workspace.sql","0024_customer_relationships.sql","0025_bill_document_heic.sql","0026_owner_unavailability_blocks.sql","0027_lark_mail_review_decisions.sql","0028_acquisition_sector_summary_indexes.sql"];
const REQUIRED_TABLES = ["people", "opportunities", "enquiries", "activity_events", "owner_unavailability_blocks"];
const REQUIRED_INDEXES = ["owner_unavailability_active_window_idx","acquisition_prospects_sector_summary_idx","acquisition_events_prospect_type_idx"];

export async function readPreviewReadiness(env) {
  const baseline = { ready: false, expected_migrations: EXPECTED_PREVIEW_MIGRATIONS.length, applied_migrations: null };
  // Never query D1 if the Preview-specific variable does not match.
  if (!env || env.EWM_PREVIEW_DATABASE_ID !== PREVIEW_DB_UUID) {
    return { ...baseline, status: "preview_configuration_not_verified" };
  }
  if (!(await isVerifiedPreviewDatabase(env))) {
    return { ...baseline, status: "preview_database_identity_not_verified" };
  }
  try {
    const history = await env.DB.prepare("SELECT name FROM d1_migrations ORDER BY id").all();
    if (!Array.isArray(history?.results)) {
      return { ...baseline, status: "migration_history_unavailable" };
    }
    const names = history.results.map(row => row?.name);
    if (names.length !== EXPECTED_PREVIEW_MIGRATIONS.length ||
      !names.every((name, i) => name === EXPECTED_PREVIEW_MIGRATIONS[i])) {
      return { ...baseline, applied_migrations: names.length, status: "preview_migrations_not_ready" };
    }
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?,?,?,?)"
    ).bind(...REQUIRED_TABLES).all();
    if (!Array.isArray(tables?.results)) {
      return { ...baseline, applied_migrations: names.length, status: "preview_schema_unavailable" };
    }
    const found = new Set(tables.results.map(row => row?.name));
    if (REQUIRED_TABLES.some(name => !found.has(name))) {
      return { ...baseline, applied_migrations: names.length, status: "preview_schema_incomplete" };
    }
    const indexes = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name IN (?,?,?)")
      .bind(...REQUIRED_INDEXES).all();
    if (!Array.isArray(indexes?.results) ||
      REQUIRED_INDEXES.some(name => !indexes.results.some(row => row?.name === name))) {
      return { ...baseline, applied_migrations: names.length, status: "preview_schema_incomplete" };
    }
    return { ready: true, expected_migrations: names.length, applied_migrations: names.length, status: "ready_for_isolated_testing" };
  } catch {
    return { ...baseline, status: "preview_schema_unavailable" };
  }
}
