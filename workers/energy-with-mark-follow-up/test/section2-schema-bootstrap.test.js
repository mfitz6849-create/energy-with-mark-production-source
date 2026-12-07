import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { section2SchemaStatus, section2BootstrapMigrations } from "../src/section2-schema-bootstrap.js";

const migrationNames = ["0014_lark_mail_folder_sync_state.sql", "0015_proposal_delivery.sql", "0016_assessment_reports.sql"];
const objectTypes = (name) => name.endsWith("_idx") ? "index" :
  name.includes("_before_insert") || name.includes("_after_insert") || name.includes("_after_delete") ? "trigger" : "table";

test("the migration inventory matches exact reviewed source files and does not expose a mutating helper", async () => {
  assert.deepEqual(section2BootstrapMigrations.map(migration => migration.name), migrationNames);
  const helper = await readFile(new URL("../src/section2-schema-bootstrap.js", import.meta.url), "utf8");
  assert.doesNotMatch(helper, /export async function ensureSection2AdditiveSchema|db\.exec\(/);
  const ownerRoute = await readFile(new URL("../../../functions/api/crm/enquiries.ts", import.meta.url), "utf8");
  const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.doesNotMatch(ownerRoute, /ensureSection2AdditiveSchema/);
  assert.doesNotMatch(worker, /ensureSection2AdditiveSchema/);
  for (const migration of section2BootstrapMigrations) {
    const checkedIn = await readFile(new URL("../../../migrations/" + migration.name, import.meta.url), "utf8");
    assert.equal(migration.sql, checkedIn.trim(), migration.name);
    assert.doesNotMatch(migration.sql, /(?:^|;)\s*(?:DROP\s+(?:TABLE|INDEX|TRIGGER)|ALTER\s+TABLE|DELETE\s+FROM|REPLACE\s+INTO)\b/im, `${migration.name} must not contain destructive statements`);
    assert.match(migration.sql, /CREATE TABLE IF NOT EXISTS/i);
  }
});

function mockDb({ objects = "none", history = "none", prerequisite = true, missingColumn = false } = {}) {
  const names = new Map(prerequisite
    ? [["enquiries","table"], ["opportunities","table"], ["d1_migrations","table"]]
    : [["enquiries","table"]]);
  const expected = section2BootstrapMigrations.flatMap(migration => migration.objects);
  if (objects === "all") expected.forEach(name => names.set(name, objectTypes(name)));
  if (objects === "partial") section2BootstrapMigrations[0].objects.forEach(name => names.set(name, objectTypes(name)));
  const recorded = history === "all" ? migrationNames : history === "partial" ? migrationNames.slice(0,1) : [];
  let readCount = 0;
  return {
    get readCount() { return readCount; },
    prepare(sql) {
      readCount++;
      if (sql.startsWith("SELECT name, type FROM sqlite_master")) {
        return { bind(...requested) { return { async all() {
          return { results: requested.filter(name => names.has(name)).map(name => ({name,type:names.get(name)})) };
        }};}};
      }
      if (sql.startsWith("SELECT name FROM d1_migrations")) {
        return { bind(...requested) { return { async all() {
          return { results: requested.filter(name => recorded.includes(name)).map(name => ({name})) };
        }};}};
      }
      if (sql.startsWith("PRAGMA table_info(")) {
        const table = sql.slice("PRAGMA table_info(".length, -1);
        const map = {
          assessment_reports: ["id","enquiry_id","handoff_id","file_bytes","owner_email","status"],
          proposal_documents: ["id","enquiry_id","opensolar_project_id","file_bytes"],
          lark_mail_folder_sync_state: ["folder_id","backfill_complete"]
        };
        const columns = map[table];
        if (!columns) throw Error("Unapproved table introspection: " + table);
        return {async all() { return {results: (missingColumn ? columns.slice(1) : columns).map(name => ({name})) }; }};
      }
      throw Error("Unexpected query: " + sql);
    },
    async exec() { throw Error("A schema write was attempted in the read-only audit"); },
    async batch() { throw Error("A database batch was attempted in the read-only audit"); }
  };
}

test("complete objects AND canonical migration history are required for Ready", async () => {
  const db = mockDb({objects:"all",history:"all"});
  const result = await section2SchemaStatus(db);
  assert.equal(result.ready,true);
  assert.equal(result.state,"ready");
  assert.deepEqual(result.migrations_recorded,migrationNames);
  assert.deepEqual(result.migrations_missing,[]);
});

test("old implicit bootstrap cannot masquerade as applied Wrangler migrations", async () => {
  const result = await section2SchemaStatus(mockDb({objects:"all",history:"none"}));
  assert.equal(result.ready,false);
  assert.equal(result.state,"untracked_schema");
  assert.deepEqual(result.migrations_missing,migrationNames);
});

test("partial schema, missing prerequisites and malformed columns fail closed", async () => {
  const partial = await section2SchemaStatus(mockDb({objects:"partial",history:"partial"}));
  assert.equal(partial.ready,false);
  assert.equal(partial.state,"partial");
  const missing = await section2SchemaStatus(mockDb({prerequisite:false}));
  assert.equal(missing.ready,false);
  assert.equal(missing.state,"prerequisite_missing");
  const shape = await section2SchemaStatus(mockDb({objects:"all",history:"all",missingColumn:true}));
  assert.equal(shape.ready,false);
  assert.equal(shape.state,"schema_shape_mismatch");
  assert.ok(shape.missing_columns.length>0);
});

test("no automatic schema modification exists in ordinary CRM and cron entrypoints", async () => {
  const crm = await readFile(new URL("../../../functions/api/crm/enquiries.ts", import.meta.url), "utf8");
  const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const inspector = await readFile(new URL("../../../functions/api/crm/section2-schema.ts", import.meta.url), "utf8");
  assert.doesNotMatch(crm, /ensureSection2AdditiveSchema|db\.exec/);
  assert.doesNotMatch(worker, /ensureSection2AdditiveSchema/);
  assert.match(inspector, /requireOwner/);
  assert.doesNotMatch(inspector, /\.run\(|\.exec\(|\.batch\(/);
});
