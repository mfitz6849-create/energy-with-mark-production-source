// Explicit, owner-approved repair for exactly two legacy Lark indexes.
// No migration-ledger creation, customer-row changes, arbitrary SQL, or cron execution.
import { auditLegacySection2Baseline } from "./section2-legacy-baseline.mjs";

// Exact reviewed statements from migrations/0011_lark_mail_messages.sql.
export const LEGACY_LARK_INDEXES = Object.freeze([
  { name: "lark_mail_messages_received_idx",
    sql: "CREATE INDEX IF NOT EXISTS lark_mail_messages_received_idx\n  ON lark_mail_messages(folder_id, received_at DESC);" },
  { name: "lark_mail_messages_contact_idx",
    sql: "CREATE INDEX IF NOT EXISTS lark_mail_messages_contact_idx\n  ON lark_mail_messages(person_id, received_at DESC);" }
]);

export function legacyIndexRepairEligibility(audit) {
  const expected = LEGACY_LARK_INDEXES.map(item => item.name).sort();
  const missing = [...(audit?.missing_objects ?? [])].sort();
  const eligible = audit?.legacy_ledger_missing === true &&
    audit?.lark_0014_table_shape_matches === true &&
    audit?.expected_objects === 33 &&
    audit?.matching_objects === 31 &&
    Array.isArray(audit.missing_columns) && audit.missing_columns.length === 0 &&
    missing.length === 2 && missing.every((name, i) => name === expected[i]);
  return { eligible, state: eligible ? "two_legacy_indexes_only" : "held_for_review" };
}

function normaliseSql(value) {
  // SQLite stores the executed CREATE INDEX in sqlite_master.sql but removes
  // IF NOT EXISTS. Compare the effective fixed DDL, not this optional clause.
  return String(value ?? "")
    .replace(/\bIF\s+NOT\s+EXISTS\b/gi, "")
    .replace(/\s+/g, " ").trim().replace(/;$/, "").trim().toLowerCase();
}

export async function restoreMissingLarkIndexesOnce(db) {
  if (!db?.prepare || !db?.batch || !db?.withSession) throw Error("section2_repair_d1_capability_missing");
  const before = await auditLegacySection2Baseline(db);
  const plan = legacyIndexRepairEligibility(before);
  if (!plan.eligible) throw Error("section2_repair_existing_schema_unsafe");

  // Use D1's first-primary session so we can retain a pre-write consistency
  // bookmark. A Time Travel restore must still be explicitly authorised.
  const session = db.withSession("first-primary");
  await session.prepare("SELECT name FROM sqlite_master WHERE name = 'lark_mail_messages' LIMIT 1").all();
  const raw = session.getBookmark();
  const bookmark = typeof raw === "string" ? raw :
    typeof raw?.bookmark === "string" ? raw.bookmark : null;
  if (!bookmark) throw Error("section2_repair_recovery_bookmark_unavailable");

  // Batch is atomic. Statements add indexes, not change/delete customer rows.
  await db.batch(LEGACY_LARK_INDEXES.map(item => db.prepare(item.sql)));

  // Inspect SQL definitions, not just names, to reject unexpected structures.
  const definitions = await db.prepare(
    "SELECT name, type, sql FROM sqlite_master WHERE name IN (?, ?)"
  ).bind(...LEGACY_LARK_INDEXES.map(item => item.name)).all();
  const seen = new Map((definitions.results ?? []).map(row => [row.name, row]));
  for (const expected of LEGACY_LARK_INDEXES) {
    const actual = seen.get(expected.name);
    if (!actual || actual.type !== "index" ||
        normaliseSql(actual.sql) !== normaliseSql(expected.sql)) {
      throw Error("section2_repair_index_definition_mismatch");
    }
  }
  const after = await auditLegacySection2Baseline(db);
  if (after.missing_objects.length || after.missing_columns.length ||
      !after.legacy_ledger_missing || !after.lark_0014_table_shape_matches) {
    throw Error("section2_repair_postcheck_failed");
  }
  return {
    state: "legacy_indexes_restored",
    repaired_index_names: LEGACY_LARK_INDEXES.map(item => item.name),
    recovery_bookmark: bookmark,
    migration_history_still_missing: true,
    next_action: "separate_audited_migration_history_reconciliation"
  };
}
