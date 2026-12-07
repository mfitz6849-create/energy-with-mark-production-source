// Strictly scoped safety policy for the additive, index-only migration 0028.
// It never authorises earlier data rewrites or a different migration.
export const INDEX_ONLY_MIGRATION = "0028_acquisition_sector_summary_indexes.sql";
export const INDEX_ONLY_NAMES = Object.freeze([
  "acquisition_prospects_sector_summary_idx",
  "acquisition_events_prospect_type_idx"
]);
const APPROVED = Object.freeze({
  acquisition_prospects_sector_summary_idx: Object.freeze({
    table: "acquisition_prospects",
    sql: "CREATE INDEX IF NOT EXISTS acquisition_prospects_sector_summary_idx ON acquisition_prospects(sector, contact_email, contact_basis, id) WHERE contact_suppressed=0 AND status<>'disqualified'"
  }),
  acquisition_events_prospect_type_idx: Object.freeze({
    table: "acquisition_events",
    sql: "CREATE INDEX IF NOT EXISTS acquisition_events_prospect_type_idx ON acquisition_events(prospect_id, event_type)"
  })
});
const normalized = value => typeof value === "string"
  ? value.toLowerCase().replace(/\s+/g, "").replace(/ifnotexists/g, "").replace(/;$/g, "")
  : "";
export function isIndexOnlyMigration(state) {
  return state?.ready === true && state.applied === 27 && state.next === INDEX_ONLY_MIGRATION;
}
export function inspectIndexOnlySchema(rows, requireBothIndexes = false) {
  if (!Array.isArray(rows)) return {ready:false, reason:"index_migration_schema_unavailable"};
  const tables = new Set(rows.filter(row=>row?.type==="table").map(row=>row.name));
  if (!tables.has("acquisition_prospects") || !tables.has("acquisition_events"))
    return {ready:false, reason:"index_migration_required_tables_missing"};
  for (const name of INDEX_ONLY_NAMES) {
    const found = rows.filter(row=>row?.name===name);
    if (requireBothIndexes && found.length!==1)
      return {ready:false, reason:"index_migration_index_missing"};
    if (found.length > 1) return {ready:false, reason:"index_migration_name_conflict"};
    if (found.length === 1) {
      const row = found[0], approved = APPROVED[name];
      if (row.type!=="index" || row.tbl_name!==approved.table || normalized(row.sql)!==normalized(approved.sql))
        return {ready:false, reason:"index_migration_existing_definition_conflict"};
    }
  }
  return {ready:true, reason:null};
}
