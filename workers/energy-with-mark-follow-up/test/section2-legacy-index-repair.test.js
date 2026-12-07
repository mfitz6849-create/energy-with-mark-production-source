import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { legacyBaselineObjects, legacyBaselineColumns } from "../../../functions/section2-legacy-baseline.mjs";
import {
  LEGACY_LARK_INDEXES, legacyIndexRepairEligibility, restoreMissingLarkIndexesOnce
} from "../../../functions/section2-legacy-index-repair.mjs";

const missingNames = LEGACY_LARK_INDEXES.map(x=>x.name);
function fakeDb({bookmark="first-primary-recovery",missingExtra=null,wrongLark=false}={}) {
  const objects = new Map(legacyBaselineObjects
    .filter(x=>!missingNames.includes(x.name) && x.name!==missingExtra)
    .map(x=>[x.name,{type:x.type,sql:null}]));
  let batches=0;
  let changesToCustomerRows=0;
  function statement(sql,args=[]) {
    return {
      sql,args,
      bind(...values) {return statement(sql,values);},
      async all() {
        if (sql.startsWith("SELECT name, type FROM sqlite_master")) {
          return {results:args.filter(name=>objects.has(name)).map(name=>({name,type:objects.get(name).type}))};
        }
        if (sql.startsWith("PRAGMA table_info(")) {
          const table=sql.slice("PRAGMA table_info(".length,-1);
          return {results:legacyBaselineColumns[table].map(name=>({
            name,type:table==="lark_mail_folder_sync_state" && name==="backfill_complete"?"INTEGER":"TEXT",
            pk:table==="lark_mail_folder_sync_state" && name==="folder_id" && !wrongLark ? 1:0,
            notnull:table==="lark_mail_folder_sync_state" &&
              ["backfill_complete","updated_at"].includes(name)?1:0,
            dflt_value:table==="lark_mail_folder_sync_state" && name==="backfill_complete" ? "0":
              table==="lark_mail_folder_sync_state" && name==="updated_at"?"CURRENT_TIMESTAMP":null
          }))};
        }
        if (sql.startsWith("SELECT name, type, sql FROM sqlite_master")) {
          return {results:args.filter(name=>objects.has(name)).map(name=>({
            name,type:objects.get(name).type,sql:objects.get(name).sql
          }))};
        }
        if (sql.startsWith("SELECT name FROM sqlite_master WHERE name = 'lark_mail_messages'")) {
          return {results:objects.has("lark_mail_messages")?[{name:"lark_mail_messages"}]:[]};
        }
        throw Error("Unexpected SELECT: "+sql);
      }
    };
  }
  return {
    prepare:statement,
    withSession(mode) {
      assert.equal(mode,"first-primary");
      return {prepare:statement,getBookmark() {return bookmark;}};
    },
    async batch(queries) {
      batches++;
      assert.equal(queries.length,2);
      for (const [i,q] of queries.entries()) {
        assert.equal(q.sql,LEGACY_LARK_INDEXES[i].sql);
        assert.equal(q.sql.slice(0,12),"CREATE INDEX");
        // Match actual SQLite storage: it strips IF NOT EXISTS in sqlite_master.sql.
        objects.set(LEGACY_LARK_INDEXES[i].name,{type:"index",sql:q.sql.replace(/\bIF\s+NOT\s+EXISTS\b/i, "")});
      }
    },
    get batches() {return batches;},
    get changesToCustomerRows() {return changesToCustomerRows;}
  };
}

test("the two index definitions are unchanged from the canonical 0011 migration", async () => {
  const sql=(await readFile(new URL("../../../migrations/0011_lark_mail_messages.sql",import.meta.url),"utf8"))
    .replace(/\r\n/g,"\n");
  const source=[...sql.matchAll(/CREATE INDEX IF NOT EXISTS [\s\S]+?;/g)].map(x=>x[0]);
  assert.deepEqual(LEGACY_LARK_INDEXES.map(x=>x.sql),source);
});

test("the observed Production state may restore indexes but not migration history", async () => {
  const db=fakeDb();
  const result=await restoreMissingLarkIndexesOnce(db);
  assert.deepEqual(result.repaired_index_names,missingNames);
  assert.equal(result.migration_history_still_missing,true);
  assert.equal(result.recovery_bookmark,"first-primary-recovery");
  assert.equal(db.batches,1);
  assert.equal(db.changesToCustomerRows,0);
  assert.equal(result.state,"legacy_indexes_restored");
  // Prevent false positives: previously the same valid SQLite index definitions
  // falsely raised section2_repair_index_definition_mismatch after a committed batch.

  await assert.rejects(()=>restoreMissingLarkIndexesOnce(db),/section2_repair_existing_schema_unsafe/);
  assert.equal(db.batches,1);
});

test("index repair fails closed with missing prerequisite, wrong Lark definition, or missing bookmark", async () => {
  const badBaseline=fakeDb({missingExtra:"enquiries"});
  await assert.rejects(()=>restoreMissingLarkIndexesOnce(badBaseline),/section2_repair_existing_schema_unsafe/);
  assert.equal(badBaseline.batches,0);
  const badLark=fakeDb({wrongLark:true});
  await assert.rejects(()=>restoreMissingLarkIndexesOnce(badLark),/section2_repair_existing_schema_unsafe/);
  assert.equal(badLark.batches,0);
  const noRecovery=fakeDb({bookmark:null});
  await assert.rejects(()=>restoreMissingLarkIndexesOnce(noRecovery),/section2_repair_recovery_bookmark_unavailable/);
  assert.equal(noRecovery.batches,0);
});

test("the owner UI and route prevent GET, Preview, cross-site and unapproved repair", async () => {
  const route=await readFile(new URL("../../../functions/api/crm/section2-restore-lark-indexes.ts",import.meta.url),"utf8");
  const ui=await readFile(new URL("../../../crm/setup/setup.js",import.meta.url),"utf8");
  assert.match(route,/onRequestPost/);
  assert.doesNotMatch(route,/onRequestGet|onScheduled/);
  assert.match(route,/requireOwner/);
  assert.match(route,/same-origin/);
  assert.match(route,/energywithmark\.com\.au/);
  assert.match(route,/RESTORE_ONLY_TWO_LARK_INDEXES_0011/);
  assert.match(ui,/legacy_index_repair\?\.eligible/);
  assert.match(ui,/RESTORE_ONLY_TWO_LARK_INDEXES_0011/);
});
