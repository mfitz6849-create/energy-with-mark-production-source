// Safe, non-mutating migration status for the owner's unavailable-time feature.
// A table count alone is not evidence of a completed D1 migration.
const MIGRATION = "0026_owner_unavailability_blocks.sql";
const REQUIRED_COLUMNS = [
  "id", "starts_at", "ends_at", "label", "status", "created_by", "created_at", "cancelled_at",
];

export async function ownerAvailabilitySchemaStatus(db) {
  try {
    if (!db || typeof db.prepare !== "function") return "unavailable";
    const objects = await db.prepare(
      "SELECT name,type FROM sqlite_master WHERE name IN (?, ?) AND type IN ('table','index')"
    ).bind("owner_unavailability_blocks", "owner_unavailability_active_window_idx").all();
    const found = new Set((objects.results || []).map(item => item.name + ":" + item.type));
    if (!found.has("owner_unavailability_blocks:table") && !found.has("owner_unavailability_active_window_idx:index")) return "pending";
    if (!found.has("owner_unavailability_blocks:table") || !found.has("owner_unavailability_active_window_idx:index")) return "schema_mismatch";
    const columns = await db.prepare("PRAGMA table_info(owner_unavailability_blocks)").all();
    const columnNames = new Set((columns.results || []).map(item => item.name));
    if (REQUIRED_COLUMNS.some(name => !columnNames.has(name))) return "schema_mismatch";
    const migration = await db.prepare(
      "SELECT name FROM d1_migrations WHERE name=? LIMIT 1"
    ).bind(MIGRATION).first();
    return migration && migration.name === MIGRATION ? "ready" : "untracked";
  } catch {
    return "unavailable";
  }
}
