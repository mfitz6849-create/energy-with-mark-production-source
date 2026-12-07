import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  auditLegacySection2Baseline, legacyBaselineObjects, legacyBaselineColumns
} from "../../../functions/section2-legacy-baseline.mjs";

const migrationFiles = [
  "0001_initial.sql", "0002_anonymous_calculator_events.sql", "0003_detailed_calculator_events.sql",
  "0004_calculator_quality_events.sql", "0005_contact_and_marketing_preferences.sql",
  "0006_customer_progress.sql", "0007_bill_documents.sql", "0008_lark_mail_connection.sql",
  "0009_properties.sql", "0010_enquiry_calculator_snapshot.sql", "0011_lark_mail_messages.sql",
  "0012_opportunity_properties.sql", "0013_legacy_business_records.sql",
  "0014_lark_mail_folder_sync_state.sql"
];

test("legacy audit allowlist matches 14 canonical migration files, not a guessed schema", async () => {
  const objects = [];
  const columns = {};
  for (const name of migrationFiles) {
    const sql = await readFile(new URL("../../../migrations/" + name, import.meta.url), "utf8");
    for (const item of sql.matchAll(/\bCREATE\s+(TABLE|INDEX|TRIGGER)\s+IF\s+NOT\s+EXISTS\s+([a-z_0-9]+)/gi)) {
      objects.push({type:item[1].toLowerCase(),name:item[2]});
      if (item[1].toLowerCase() === "table") {
        const body = sql.slice(item.index + item[0].length).split(/\n\);/)[0];
        columns[item[2]] = [...body.matchAll(/^\s+([a-z_][a-z_0-9]*)\s+(TEXT|INTEGER|BLOB|REAL|NUMERIC)\b/gim)].map(c=>c[1]);
      }
    }
    for (const item of sql.matchAll(/\bALTER\s+TABLE\s+([a-z_0-9]+)\s+ADD\s+COLUMN\s+([a-z_0-9]+)\b/gi)) {
      (columns[item[1]] ||= []).push(item[2]);
    }
  }
  assert.deepEqual(legacyBaselineObjects,objects);
  assert.deepEqual(legacyBaselineColumns,columns);
});

function mockedDb({omitObject,omitColumn,invalidLark=false,ledger=false}={}) {
  const objects = new Map(legacyBaselineObjects.filter(o=>o.name!==omitObject).map(o=>[o.name,o.type]));
  if (ledger) objects.set("d1_migrations","table");
  const readings=[];
  return {
    readings,
    prepare(sql) {
      readings.push(sql);
      let args=[];
      return {
        bind(...values) {args=values;return this;},
        async all() {
          if (sql.startsWith("SELECT name, type FROM sqlite_master")) {
            return {results:args.filter(n=>objects.has(n)).map(name=>({name,type:objects.get(name)}))};
          }
          if (sql.startsWith("PRAGMA table_info(")) {
            const table=sql.slice("PRAGMA table_info(".length,-1);
            const names=legacyBaselineColumns[table];
            assert.ok(names,"Unexpected inspected table "+table);
            const columns=names.filter(name=>table+"."+name!==omitColumn).map(name=>({
              name,
              type: table==="lark_mail_folder_sync_state" && name==="backfill_complete" ? "INTEGER" : "TEXT",
              pk: table==="lark_mail_folder_sync_state" && name==="folder_id" ? 1 : 0,
              notnull: table==="lark_mail_folder_sync_state" && (name==="backfill_complete"||name==="updated_at") ? 1 : 0,
              dflt_value: table==="lark_mail_folder_sync_state" && name==="backfill_complete" ? "0" :
                table==="lark_mail_folder_sync_state" && name==="updated_at" ? "CURRENT_TIMESTAMP" : null
            }));
            if (invalidLark && table==="lark_mail_folder_sync_state") {
              columns[0].pk=0;
            }
            return {results:columns};
          }
          throw Error("Unexpected baseline query "+sql);
        }
      };
    },
    async batch() { throw Error("Never run mutations from a baseline audit"); },
    async exec() { throw Error("Never run mutation SQL"); }
  };
}

test("complete legacy schema with no ledger is reported as present but NEVER automatically adopted", async () => {
  const db=mockedDb();
  const audit=await auditLegacySection2Baseline(db);
  assert.equal(audit.matching_objects,33);
  assert.equal(audit.expected_objects,33);
  assert.deepEqual(audit.missing_objects,[]);
  assert.deepEqual(audit.missing_columns,[]);
  assert.equal(audit.lark_0014_table_shape_matches,true);
  assert.equal(audit.legacy_ledger_missing,true);
  assert.equal(audit.can_automatically_adopt_migrations,false);
  assert.equal(audit.read_only,true);
  assert.equal(audit.status,"baseline_objects_present");
  assert.ok(db.readings.every(q=>q.startsWith("SELECT")||q.startsWith("PRAGMA table_info")));
});

test("incomplete and incompatible legacy schemas are reported and cannot be adopted", async () => {
  const missing = await auditLegacySection2Baseline(mockedDb({
    omitObject:"bill_documents",omitColumn:"enquiries.properties_json"
  }));
  assert.ok(missing.missing_objects.includes("bill_documents"));
  assert.ok(missing.missing_columns.includes("enquiries.properties_json"));
  assert.equal(missing.status,"baseline_incomplete_or_incompatible");
  const lark = await auditLegacySection2Baseline(mockedDb({invalidLark:true,ledger:true}));
  assert.equal(lark.lark_0014_table_shape_matches,false);
  assert.equal(lark.status,"baseline_incomplete_or_incompatible");
  assert.equal(lark.legacy_ledger_missing,false);
});

test("the owner API and user interface expose the read-only baseline without enabling migration", async () => {
  const api=await readFile(new URL("../../../functions/api/crm/section2-schema.ts",import.meta.url),"utf8");
  const ui=await readFile(new URL("../../../crm/setup/setup.js",import.meta.url),"utf8");
  assert.match(api,/requireOwner/);
  assert.match(api,/auditLegacySection2Baseline/);
  assert.match(ui,/legacy_baseline\?\.legacy_ledger_missing/);
  assert.doesNotMatch(api,/\.run\(|\.exec\(|\.batch\(/);
});
