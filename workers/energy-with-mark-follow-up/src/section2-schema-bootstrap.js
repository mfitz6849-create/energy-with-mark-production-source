// Narrow, one-time schema bootstrap for the approved additive Section 2 migrations.
// Purpose: use the already-authorised Cloudflare D1 Worker binding; no Wrangler login,
// Chrome, public SQL endpoint, API token, or arbitrary SQL input is required.
// The canonical migration files remain authoritative; tests compare their exact bytes.
const migrations = [
  {
    "name": "0014_lark_mail_folder_sync_state.sql",
    "objects": [
      "lark_mail_folder_sync_state"
    ],
    "sql": "CREATE TABLE IF NOT EXISTS lark_mail_folder_sync_state (\n  folder_id TEXT PRIMARY KEY,\n  page_token TEXT,\n  backfill_complete INTEGER NOT NULL DEFAULT 0,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "name": "0015_proposal_delivery.sql",
    "objects": [
      "proposal_document_storage_usage",
      "proposal_documents",
      "proposal_documents_enquiry_idx",
      "proposal_documents_capacity_before_insert",
      "proposal_documents_usage_after_insert",
      "proposal_documents_usage_after_delete"
    ],
    "sql": "CREATE TABLE IF NOT EXISTS proposal_document_storage_usage (\n  id INTEGER PRIMARY KEY CHECK (id=1),\n  used_bytes INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0)\n);\nINSERT OR IGNORE INTO proposal_document_storage_usage (id, used_bytes) VALUES (1, 0);\n\nCREATE TABLE IF NOT EXISTS proposal_documents (\n  id TEXT PRIMARY KEY,\n  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,\n  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),\n  opensolar_project_id TEXT NOT NULL,\n  proposal_version TEXT NOT NULL,\n  filename TEXT NOT NULL,\n  sha256 TEXT NOT NULL CHECK (length(sha256)=64),\n  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 1800000),\n  file_bytes BLOB NOT NULL,\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  UNIQUE(enquiry_id, opensolar_project_id, proposal_version)\n);\nCREATE INDEX IF NOT EXISTS proposal_documents_enquiry_idx ON proposal_documents(enquiry_id, created_at DESC);\n\nCREATE TRIGGER IF NOT EXISTS proposal_documents_capacity_before_insert\nBEFORE INSERT ON proposal_documents\nWHEN (SELECT used_bytes FROM proposal_document_storage_usage WHERE id=1) + NEW.byte_size > 50000000\nBEGIN\n  SELECT RAISE(ABORT, 'EWM_PROPOSAL_STORAGE_LIMIT');\nEND;\nCREATE TRIGGER IF NOT EXISTS proposal_documents_usage_after_insert\nAFTER INSERT ON proposal_documents\nBEGIN\n  UPDATE proposal_document_storage_usage SET used_bytes=used_bytes+NEW.byte_size WHERE id=1;\nEND;\nCREATE TRIGGER IF NOT EXISTS proposal_documents_usage_after_delete\nAFTER DELETE ON proposal_documents\nBEGIN\n  UPDATE proposal_document_storage_usage SET used_bytes=MAX(0,used_bytes-OLD.byte_size) WHERE id=1;\nEND;"
  },
  {
    "name": "0016_assessment_reports.sql",
    "objects": [
      "assessment_report_storage_usage",
      "assessment_reports",
      "assessment_reports_enquiry_idx",
      "assessment_reports_capacity_before_insert",
      "assessment_reports_usage_after_insert",
      "assessment_reports_usage_after_delete"
    ],
    "sql": "CREATE TABLE IF NOT EXISTS assessment_report_storage_usage (\n  id INTEGER PRIMARY KEY CHECK (id = 1),\n  used_bytes INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0)\n);\nINSERT OR IGNORE INTO assessment_report_storage_usage (id, used_bytes) VALUES (1, 0);\nCREATE TABLE IF NOT EXISTS assessment_reports (\n  id TEXT PRIMARY KEY,\n  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,\n  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),\n  handoff_id TEXT NOT NULL,\n  handoff_sha256 TEXT NOT NULL CHECK (length(handoff_sha256) = 64),\n  filename TEXT NOT NULL,\n  mime_type TEXT NOT NULL CHECK (mime_type = 'application/pdf'),\n  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 700000),\n  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),\n  file_bytes BLOB NOT NULL,\n  manifest_json TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'owner_review' CHECK (status IN ('owner_review','approved','rejected','superseded','sent')),\n  owner_email TEXT NOT NULL,\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  UNIQUE (enquiry_id, handoff_id)\n);\nCREATE INDEX IF NOT EXISTS assessment_reports_enquiry_idx ON assessment_reports(enquiry_id, created_at DESC);\nCREATE TRIGGER IF NOT EXISTS assessment_reports_capacity_before_insert\nBEFORE INSERT ON assessment_reports\nWHEN (SELECT used_bytes FROM assessment_report_storage_usage WHERE id = 1) + NEW.byte_size > 50000000\nBEGIN SELECT RAISE(ABORT, 'EWM_ASSESSMENT_REPORT_STORAGE_LIMIT'); END;\nCREATE TRIGGER IF NOT EXISTS assessment_reports_usage_after_insert\nAFTER INSERT ON assessment_reports\nBEGIN UPDATE assessment_report_storage_usage SET used_bytes = used_bytes + NEW.byte_size WHERE id = 1; END;\nCREATE TRIGGER IF NOT EXISTS assessment_reports_usage_after_delete\nAFTER DELETE ON assessment_reports\nBEGIN UPDATE assessment_report_storage_usage SET used_bytes = MAX(0, used_bytes - OLD.byte_size) WHERE id = 1; END;"
  }
];


// Read-only inventory. This module intentionally exposes no D1 schema write function.
// Migrations are applied only by an explicitly authorised, controlled migration runner.
// A successful table count is not enough to establish migration readiness.
const prerequisites = ["enquiries", "opportunities", "d1_migrations"];
const expected = migrations.flatMap(item => item.objects.map(name => ({
  name,
  type: name.endsWith("_idx") ? "index" :
    name.includes("_before_insert") || name.includes("_after_insert") || name.includes("_after_delete") ? "trigger" : "table"
})));
const expectedNames = [...prerequisites, ...expected.map(object => object.name)];
const migrationNames = migrations.map(item => item.name);
const expectedColumns = {
  assessment_reports: ["id", "enquiry_id", "handoff_id", "file_bytes", "owner_email", "status"],
  proposal_documents: ["id", "enquiry_id", "opensolar_project_id", "file_bytes"],
  lark_mail_folder_sync_state: ["folder_id", "backfill_complete"]
};

export async function section2SchemaStatus(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("section2_db_binding_missing");
  const results = await db.prepare(
    "SELECT name, type FROM sqlite_master WHERE name IN (" + expectedNames.map(() => "?").join(",") + ")"
  ).bind(...expectedNames).all();
  const actual = new Map((results.results ?? []).map(row => [row.name, row.type]));
  const missingPrerequisites = prerequisites.filter(name => actual.get(name) !== "table");
  const missingObjects = expected.filter(object => actual.get(object.name) !== object.type)
    .map(object => object.name);
  const shapeErrors = [];
  for (const [table, required] of Object.entries(expectedColumns)) {
    if (actual.get(table) !== "table") continue;
    // Identifiers are only the hard-coded allowlisted table names above.
    const columns = await db.prepare("PRAGMA table_info(" + table + ")").all();
    const names = new Set((columns.results ?? []).map(column => column.name));
    for (const name of required) if (!names.has(name)) shapeErrors.push(table + "." + name);
  }

  let migrationHistory = [];
  if (actual.get("d1_migrations") === "table") {
    // Read only. Never fabricate applied migration history.
    const rows = await db.prepare(
      "SELECT name FROM d1_migrations WHERE name IN (" + migrationNames.map(() => "?").join(",") + ")"
    ).bind(...migrationNames).all();
    migrationHistory = (rows.results ?? []).map(row => row.name);
  }
  const recorded = new Set(migrationHistory);
  const missingMigrations = migrationNames.filter(name => !recorded.has(name));
  const ready = missingPrerequisites.length === 0 && missingObjects.length === 0 &&
    shapeErrors.length === 0 && missingMigrations.length === 0;
  const untracked = missingObjects.length === 0 && missingMigrations.length > 0;
  const state = ready ? "ready" : missingPrerequisites.length > 0 ? "prerequisite_missing" :
    shapeErrors.length > 0 ? "schema_shape_mismatch" : untracked ? "untracked_schema" :
    (migrationHistory.length > 0 || missingObjects.length < expected.length) ? "partial" : "pending";
  return {
    ready, state,
    objects_present: expected.length - missingObjects.length, objects_expected: expected.length,
    missing_prerequisites: missingPrerequisites, missing_objects: missingObjects,
    missing_columns: shapeErrors, migrations_recorded: migrationHistory,
    migrations_missing: missingMigrations
  };
}

// This remains available for test-only parity with the checked-in SQL files.
// The runtime has no implicit or exposed migration action.
export const section2BootstrapMigrations = migrations;
