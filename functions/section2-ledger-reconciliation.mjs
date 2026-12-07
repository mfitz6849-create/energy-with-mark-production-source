// Owner-authorised, one-time adoption of existing canonical 0001-0014
// schema baseline followed by the two approved Section 2 additive migrations.
// No customer-row modification, message sending, arbitrary SQL, or GET call.
// The adoption record distinguishes a structurally adopted baseline from
// historical proof that each individual migration actually executed.
import { section2SchemaStatus, section2BootstrapMigrations } from
  "../workers/energy-with-mark-follow-up/src/section2-schema-bootstrap.js";
import { auditLegacySection2Baseline } from "./section2-legacy-baseline.mjs";
import { auditLegacyDDLIntegrity, sourceMigrationFilenames } from "./section2-legacy-ddl-audit.mjs";
import { reviewedStatements } from "./section2-controlled-migration.mjs";

// Separate release gate: the canonical Worker build must verify this new
// maintenance code before the owner sees an executable Production action.
// The core runner remains directly testable against a simulated D1 database.
export const BASELINE_LEDGER_ADOPTION_LIVE = true;

// Exact default Wrangler D1 migrations ledger schema.
const createLedger = "CREATE TABLE IF NOT EXISTS \"d1_migrations\" (" +
  "id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, " +
  "applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)";
const createAdoption = "CREATE TABLE IF NOT EXISTS ewm_schema_baseline_adoption (" +
  "id INTEGER PRIMARY KEY CHECK (id=1), adopted_through TEXT NOT NULL, " +
  "adoption_method TEXT NOT NULL, reference_git_commit TEXT NOT NULL, " +
  "recovery_bookmark TEXT NOT NULL, adopted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)";
const adoptionNote = "verified_existing_schema_not_proof_of_historical_execution";
const approvedCommit = "b441cf01fd96d66d64135b9157016425741f4e00";
const newMigrations = section2BootstrapMigrations.slice(1);
const requiredNewObjects = newMigrations.flatMap(item => item.objects).sort();
const allLegacyNames = [...sourceMigrationFilenames];
const expectedSection2Names = section2BootstrapMigrations.map(item => item.name);

if (allLegacyNames.length !== 14 || section2BootstrapMigrations.length !== 3 ||
    allLegacyNames[13] !== "0014_lark_mail_folder_sync_state.sql" ||
    newMigrations.map(item => reviewedStatements(item.sql).length).join(",") !== "7,7") {
  throw Error("legacy_baseline_manifest_changed");
}

export function section2LedgerReconciliationPlan(schema, legacy, ddl) {
  const missing = [...(schema?.missing_objects ?? [])].sort();
  const prerequisites = [...(schema?.missing_prerequisites ?? [])].sort();
  const eligible =
    schema?.ready === false &&
    prerequisites.length === 1 && prerequisites[0] === "d1_migrations" &&
    schema.objects_present === 1 && schema.objects_expected === 13 &&
    schema.missing_columns?.length === 0 &&
    schema.migrations_recorded?.length === 0 &&
    JSON.stringify([...(schema.migrations_missing ?? [])].sort()) ===
      JSON.stringify([...expectedSection2Names].sort()) &&
    JSON.stringify(missing) === JSON.stringify(requiredNewObjects) &&
    legacy?.legacy_ledger_missing === true &&
    legacy?.expected_objects === 33 && legacy?.matching_objects === 33 &&
    legacy?.missing_objects?.length === 0 && legacy?.missing_columns?.length === 0 &&
    legacy?.lark_0014_table_shape_matches === true &&
    ddl?.ddl_matches === true && ddl?.matching_ddl === 33 &&
    ddl?.ddl_mismatches?.length === 0 &&
    ddl?.historical_execution_proven === false;
  return {
    eligible,
    state: eligible ? "verified_baseline_ready_for_explicit_owner_adoption"
      : "existing_schema_requires_review",
    automatic_execution: false,
    approval_action_available: eligible && BASELINE_LEDGER_ADOPTION_LIVE,
    recorded_history_will_be_structural_adoption: true
  };
}

export async function adoptLegacyAndApplySection2Once(db) {
  if (!db?.prepare || !db?.batch || !db?.withSession) {
    throw Error("section2_baseline_d1_capability_missing");
  }
  const schema = await section2SchemaStatus(db);
  const legacy = await auditLegacySection2Baseline(db);
  const ddl = await auditLegacyDDLIntegrity(db);
  const plan = section2LedgerReconciliationPlan(schema, legacy, ddl);
  if (!plan.eligible) throw Error("section2_baseline_not_eligible");

  // D1-supported diagnostic PRAGMAs; reject broken records and relationships.
  const quick = await db.prepare("PRAGMA quick_check").all();
  if (quick.results?.length !== 1 ||
      String(quick.results[0].quick_check ?? "").toLowerCase() !== "ok") {
    throw Error("section2_baseline_integrity_check_failed");
  }
  const foreign = await db.prepare("PRAGMA foreign_key_check").all();
  if (!Array.isArray(foreign.results) || foreign.results.length !== 0) {
    throw Error("section2_baseline_foreign_key_check_failed");
  }

  const session = db.withSession("first-primary");
  await session.prepare("SELECT name FROM sqlite_master WHERE name='d1_migrations' LIMIT 1").all();
  const value = session.getBookmark();
  const bookmark = typeof value === "string" ? value :
    typeof value?.bookmark === "string" ? value.bookmark : null;
  if (!bookmark) throw Error("section2_baseline_recovery_bookmark_unavailable");

  // Single atomic D1 batch: on any SQL error both baseline adoption and new
  // Section 2 objects/history roll back. No existing customer rows are touched.
  const statements = [db.prepare(createLedger)];
  for (const name of allLegacyNames) {
    statements.push(db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(name));
  }
  statements.push(db.prepare(createAdoption));
  statements.push(db.prepare("INSERT INTO ewm_schema_baseline_adoption " +
    "(id, adopted_through, adoption_method, reference_git_commit, recovery_bookmark) " +
    "VALUES (1, ?, ?, ?, ?)").bind(allLegacyNames[13], adoptionNote, approvedCommit, bookmark));
  for (const migration of newMigrations) {
    for (const sql of reviewedStatements(migration.sql)) statements.push(db.prepare(sql));
    statements.push(db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(migration.name));
  }
  await db.batch(statements);

  const after = await section2SchemaStatus(db);
  if (!after.ready || after.objects_present !== 13 ||
      after.migrations_missing.length !== 0) {
    throw Error("section2_baseline_post_commit_verification_failed");
  }
  const recorded = await db.prepare("SELECT name FROM d1_migrations ORDER BY id ASC").all();
  const expectedRecorded = [...allLegacyNames, ...newMigrations.map(item => item.name)];
  if (JSON.stringify((recorded.results ?? []).map(row => String(row.name))) !==
      JSON.stringify(expectedRecorded)) {
    throw Error("section2_baseline_ledger_verification_failed");
  }
  const provenance = await db.prepare(
    "SELECT adopted_through, adoption_method FROM ewm_schema_baseline_adoption WHERE id=1"
  ).first();
  if (provenance?.adopted_through !== allLegacyNames[13] ||
      provenance?.adoption_method !== adoptionNote) {
    throw Error("section2_baseline_provenance_verification_failed");
  }

  return {
    state: "section2_schema_ready", changed: true,
    adopted_baseline_count: allLegacyNames.length,
    new_migrations: newMigrations.map(item => item.name),
    recovery_bookmark: bookmark, historical_execution_proven: false,
    customer_messages_sent: false, final: after
  };
}
