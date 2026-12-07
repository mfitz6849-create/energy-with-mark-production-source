import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reviewedStatements, applySection2MigrationsOnce, section2MigrationPlan } from "../../../functions/section2-controlled-migration.mjs";
import { section2BootstrapMigrations } from "../src/section2-schema-bootstrap.js";

const names = section2BootstrapMigrations.map(m => m.name);
const objects = section2BootstrapMigrations.flatMap(m => m.objects);
const type = name => name.endsWith("_idx") ? "index" :
  name.includes("_before_insert") || name.includes("_after_insert") || name.includes("_after_delete") ? "trigger" : "table";

function fakeDb({existingObjects=[],history=[],bookmark="test-before-release-bookmark"}={}) {
  const current = new Map([["enquiries","table"],["opportunities","table"],["d1_migrations","table"]]);
  existingObjects.forEach(name=>current.set(name,type(name)));
  const recorded = new Set(history);
  let batches = 0;
  const columns = {
    assessment_reports: ["id","enquiry_id","handoff_id","file_bytes","owner_email","status"],
    proposal_documents: ["id","enquiry_id","opensolar_project_id","file_bytes"],
    lark_mail_folder_sync_state: ["folder_id","backfill_complete"]
  };
  function statement(sql, values=[]) {
    return {
      sql, values,
      bind(...args) { return statement(sql,args); },
      async all() {
        if (sql.startsWith("SELECT name, type FROM sqlite_master")) {
          return {results:values.filter(name=>current.has(name)).map(name=>({name,type:current.get(name)}))};
        }
        if (sql.startsWith("SELECT name FROM d1_migrations WHERE")) {
          return {results:values.filter(name=>recorded.has(name)).map(name=>({name}))};
        }
        if (sql.startsWith("PRAGMA table_info(")) {
          const table=sql.slice("PRAGMA table_info(".length,-1);
          return {results:columns[table].map(name=>({name}))};
        }
        if (sql.includes("sqlite_master WHERE name='d1_migrations'")) {
          return {results:[{name:"d1_migrations"}]};
        }
        throw Error("Unrecognised read-only query: "+sql);
      }
    };
  }
  return {
    get batches() {return batches;},
    get current() {return current;},
    get recorded() {return recorded;},
    prepare:statement,
    withSession(mode) {
      assert.equal(mode,"first-primary");
      return {prepare:statement,getBookmark() {return bookmark;}};
    },
    async batch(work) {
      batches++;
      const additions = [];
      let historyName = null;
      for (const st of work) {
        if (st.sql.startsWith("INSERT INTO d1_migrations (name) VALUES")) {
          historyName=st.values[0];
          continue;
        }
        if (st.sql.startsWith("INSERT OR IGNORE INTO")) continue;
        const found=st.sql.match(/^CREATE\s+(TABLE|INDEX|TRIGGER)\s+IF NOT EXISTS\s+(\w+)/i);
        if (!found) throw Error("Unapproved write in test: "+st.sql);
        additions.push([found[2],found[1].toLowerCase()]);
      }
      if (!historyName || !names.includes(historyName)) throw Error("Missing recorded migration");
      additions.forEach(([name,category])=>current.set(name,category));
      recorded.add(historyName);
    }
  };
}

test("fixed migration parser preserves CREATE TRIGGER bodies as single D1 prepared statements", () => {
  assert.deepEqual(section2BootstrapMigrations.map(m=>reviewedStatements(m.sql).length),[1,7,7]);
  assert.throws(()=>reviewedStatements("DELETE FROM enquiries;"),/unapproved_section2_ddl/);
  assert.throws(()=>reviewedStatements("CREATE TABLE IF NOT EXISTS test (id INT)"),/unparsed_section2_ddl/);
});

test("explicit runner preserves recorded migration history and verifies the final schema", async () => {
  const db=fakeDb();
  const result=await applySection2MigrationsOnce(db);
  assert.equal(result.state,"ready");
  assert.equal(result.changed,true);
  assert.equal(result.recovery_bookmark,"test-before-release-bookmark");
  assert.deepEqual(result.applied_migrations,names);
  assert.equal(db.batches,3);
  assert.deepEqual([...db.recorded],names);
  assert.ok(objects.every(name=>db.current.has(name)));
  const again=await applySection2MigrationsOnce(db);
  assert.equal(again.state,"already_ready");
  assert.equal(again.changed,false);
  assert.equal(db.batches,3);
});

test("runner refuses untracked schema and missing recovery bookmark before any writes", async () => {
  const unexpected = fakeDb({existingObjects:[objects[0]]});
  await assert.rejects(()=>applySection2MigrationsOnce(unexpected),/section2_untracked_or_partial_schema/);
  assert.equal(unexpected.batches,0);
  const noBookmark=fakeDb({bookmark:null});
  await assert.rejects(()=>applySection2MigrationsOnce(noBookmark),/section2_recovery_bookmark_unavailable/);
  assert.equal(noBookmark.batches,0);
});

test("migration and customer actions are not callable through GET or cron", async () => {
  const crm=await readFile(new URL("../../../functions/api/crm/enquiries.ts",import.meta.url),"utf8");
  const worker=await readFile(new URL("../src/index.js",import.meta.url),"utf8");
  const route=await readFile(new URL("../../../functions/api/crm/section2-migrate.ts",import.meta.url),"utf8");
  assert.doesNotMatch(crm,/applySection2MigrationsOnce|ensureSection2AdditiveSchema/);
  assert.doesNotMatch(worker,/applySection2MigrationsOnce|ensureSection2AdditiveSchema/);
  assert.match(route,/onRequestPost/);
  assert.doesNotMatch(route,/onRequestGet/);
  assert.match(route,/requireOwner/);
  assert.match(route,/section2-reviewed-additive/);
  assert.match(route,/energywithmark\.com\.au/);
});

test("owner setup preflight hides migration action for untracked or partially recorded schema", async () => {
  const fresh = fakeDb();
  const freshStatus = await (await import("../src/section2-schema-bootstrap.js")).section2SchemaStatus(fresh);
  assert.deepEqual(section2MigrationPlan(freshStatus), {
    eligible: true, state: "eligible", pending_migrations: names
  });
  const untracked = fakeDb({existingObjects:objects,history:[]});
  const untrackedStatus = await (await import("../src/section2-schema-bootstrap.js")).section2SchemaStatus(untracked);
  assert.equal(section2MigrationPlan(untrackedStatus).state,"untracked_or_partial_schema");
  assert.equal(section2MigrationPlan(untrackedStatus).eligible,false);

  const previouslyApplied = fakeDb({
    existingObjects:section2BootstrapMigrations[0].objects,
    history:names.slice(0,1)
  });
  const partialStatus = await (await import("../src/section2-schema-bootstrap.js")).section2SchemaStatus(previouslyApplied);
  assert.deepEqual(section2MigrationPlan(partialStatus).pending_migrations,names.slice(1));
  const missingRecordedObjects = fakeDb({history:names.slice(0,1)});
  const brokenStatus = await (await import("../src/section2-schema-bootstrap.js")).section2SchemaStatus(missingRecordedObjects);
  assert.equal(section2MigrationPlan(brokenStatus).state,"recorded_schema_incomplete");
});

test("owner readiness view only exposes the setup action after authoritative preflight", async () => {
  const view = await readFile(new URL("../../../crm/setup/setup.js",import.meta.url),"utf8");
  const api = await readFile(new URL("../../../functions/api/crm/section2-schema.ts",import.meta.url),"utf8");
  assert.match(view,/data\.migration\?\.eligible === true/);
  assert.match(api,/section2MigrationPlan\(schema\)/);
});
