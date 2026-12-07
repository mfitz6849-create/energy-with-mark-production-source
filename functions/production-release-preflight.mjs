// Production owner-only READ-ONLY release observations.
// Do not interpret schema history as permission to migrate, activate, or send.
// This module deliberately has NO database write operations or customer-row queries.
import { ALL_NAMES } from "./production-migration-engine.mjs";

export const RELEASE_MIGRATIONS = ALL_NAMES;
export const RELEASE_TABLES = Object.freeze([
  "people","opportunities","enquiries","activity_events","bill_documents",
  "acquisition_prospects","social_creatives","customers","owner_unavailability_blocks","lark_mail_review_decisions"
]);
const METADATA_SQL = "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('d1_migrations','people','opportunities','enquiries','activity_events','bill_documents','acquisition_prospects','social_creatives','customers','owner_unavailability_blocks','lark_mail_review_decisions')";
const HISTORY_SQL = "SELECT name FROM d1_migrations ORDER BY id";
export async function observeProductionReleaseInventory(db) {
  const scope = "database_object_names_and_migration_history_only";
  let metadata;
  try {
    const res = await db.prepare(METADATA_SQL).all();
    if (!Array.isArray(res?.results)) throw Error("metadata_unavailable");
    metadata = new Set(res.results.map(row => row?.name).filter(x => typeof x === "string"));
  } catch {
    return { state:"unavailable", scope, history:{status:"unavailable",applied_count:null,pending_names:null}, tables:null };
  }
  const tables = Object.fromEntries(RELEASE_TABLES.map(name=>[name,metadata.has(name)]));
  if (!metadata.has("d1_migrations")) {
    // Legacy schemas may be untracked; never create a made-up migration ledger.
    return {state:"history_missing",scope,history:{status:"ledger_missing",applied_count:null,pending_names:null},tables};
  }
  let applied;
  try {
    const result=await db.prepare(HISTORY_SQL).all();
    if (!Array.isArray(result?.results)) throw Error("history_unavailable");
    applied=result.results.map(row=>row?.name);
    if (applied.some(name=>typeof name!=="string")) throw Error("invalid_migration_name");
  } catch {
    return {state:"history_unavailable",scope,history:{status:"unavailable",applied_count:null,pending_names:null},tables};
  }
  const prefixValid=applied.length<=RELEASE_MIGRATIONS.length &&
    applied.every((name,index)=>name===RELEASE_MIGRATIONS[index]);
  if (!prefixValid) {
    return {state:"history_diverged",scope,history:{status:"diverged",applied_count:applied.length,pending_names:null},tables};
  }
  const pending=RELEASE_MIGRATIONS.slice(applied.length);
  const requiredMissing=RELEASE_TABLES.filter(name=>!tables[name]);
  const state=pending.length?"migrations_pending":requiredMissing.length?"objects_missing":"history_observed_not_certified";
  return {state,scope,history:{
    status:pending.length?"ordered_prefix_pending":"expected_names_present",
    applied_count:applied.length,latest:applied.at(-1)??null,
    pending_names:pending
  },tables,critical_data_migrations_pending:pending.filter(name=>name.startsWith("0024_")||name.startsWith("0025_"))};
}
