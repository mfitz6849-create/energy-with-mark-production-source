// Opt-in, one-time, fixed-schema D1 migration runner. This module must only be called
// from the authenticated owner POST action. Never from a GET, cron or health request.
// Cloudflare D1 batch() uses a transaction, so a migration and its history row either
// both commit or both roll back. No SQL is accepted from the request.
import { section2SchemaStatus, section2BootstrapMigrations } from "../workers/energy-with-mark-follow-up/src/section2-schema-bootstrap.js";

// The approved migration files contain line-separated statements, including triggers
// whose BEGIN...END bodies contain internal semicolons. Preserve each trigger as one
// prepared statement instead of splitting on every semicolon.
export function reviewedStatements(sql) {
  const statements = [];
  let current = "";
  let trigger = false;
  for (const line of sql.split(/\r?\n/)) {
    if (!current && !line.trim()) continue;
    if (!current && /^\s*CREATE TRIGGER IF NOT EXISTS\b/i.test(line)) trigger = true;
    current += (current ? "\n" : "") + line;
    const complete = trigger ? /\bEND;\s*$/i.test(line) : /;\s*$/.test(line);
    if (!complete) continue;
    const statement = current.trim();
    if (!/^(?:CREATE (?:TABLE|INDEX|TRIGGER) IF NOT EXISTS\b|INSERT OR IGNORE INTO (?:proposal_document_storage_usage|assessment_report_storage_usage)\b)/i.test(statement)) {
      throw new Error("unapproved_section2_ddl");
    }
    statements.push(statement);
    current = "";
    trigger = false;
  }
  if (current.trim() || !statements.length) throw new Error("unparsed_section2_ddl");
  return statements;
}

const migrationSteps = section2BootstrapMigrations.map(migration => ({
  ...migration, statements: reviewedStatements(migration.sql)
}));
if (migrationSteps.map(step => step.statements.length).join(",") !== "1,7,7") {
  throw new Error("section2_migration_parity_failure");
}

export function section2MigrationPlan(status) {
  if (status.ready) return { eligible: false, state: "already_ready", pending_migrations: [] };
  if (status.missing_prerequisites?.length || status.missing_columns?.length) {
    return { eligible: false, state: "existing_schema_unsafe", pending_migrations: [] };
  }
  const recorded = new Set(status.migrations_recorded);
  const missing = new Set(status.missing_objects);
  let firstMissing = false;
  const pending = [];
  for (const migration of migrationSteps) {
    const applied = recorded.has(migration.name);
    if (!applied) firstMissing = true;
    if (applied && firstMissing) {
      return { eligible: false, state: "migration_history_out_of_order", pending_migrations: [] };
    }
    const objectPresent = migration.objects.map(name => !missing.has(name));
    if (applied && objectPresent.some(value => !value)) {
      return { eligible: false, state: "recorded_schema_incomplete", pending_migrations: [] };
    }
    if (!applied && objectPresent.some(Boolean)) {
      return { eligible: false, state: "untracked_or_partial_schema", pending_migrations: [] };
    }
    if (!applied) pending.push(migration.name);
  }
  return { eligible: pending.length > 0, state: pending.length > 0 ? "eligible" : "already_ready", pending_migrations: pending };
}

export async function applySection2MigrationsOnce(db) {
  if (!db?.withSession || !db?.batch || !db?.prepare) throw new Error("d1_migration_capability_missing");
  const before = await section2SchemaStatus(db);
  if (before.ready) return { state: "already_ready", changed: false, final: before };
  const plan = section2MigrationPlan(before);
  if (!plan.eligible) throw new Error("section2_" + plan.state);

  // Verify support for D1's point-in-time bookmark before any SQL changes.
  // Cloudflare Time Travel restore is a separate, explicitly controlled operation.
  const session = db.withSession("first-primary");
  await session.prepare("SELECT name FROM sqlite_master WHERE name='d1_migrations' LIMIT 1").all();
  const returnedBookmark = session.getBookmark();
  // D1 documents this as string | null; tolerate the historical object form too.
  const bookmark = typeof returnedBookmark === "string" ? returnedBookmark
    : returnedBookmark && typeof returnedBookmark.bookmark === "string" ? returnedBookmark.bookmark : null;
  if (!bookmark) throw new Error("section2_recovery_bookmark_unavailable");

  const applied = [];
  for (const migration of migrationSteps) {
    if (!plan.pending_migrations.includes(migration.name)) continue;
    const work = migration.statements.map(sql => db.prepare(sql));
    work.push(db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(migration.name));
    await db.batch(work);
    applied.push(migration.name);
  }

  const after = await section2SchemaStatus(db);
  if (!after.ready) throw new Error("section2_post_migration_audit_failed");
  return { state: "ready", changed: applied.length > 0,
    applied_migrations: applied, recovery_bookmark: bookmark, final: after };
}
