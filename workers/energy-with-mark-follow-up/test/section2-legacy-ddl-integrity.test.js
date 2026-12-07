import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  expectedLegacyDDL, expectedLegacyAlterColumns,
  normalizeStoredSchema, auditLegacyDDLIntegrity
} from "../../../functions/section2-legacy-ddl-audit.mjs";

const migrations = [
  "0001_initial.sql", "0002_anonymous_calculator_events.sql",
  "0003_detailed_calculator_events.sql", "0004_calculator_quality_events.sql",
  "0005_contact_and_marketing_preferences.sql", "0006_customer_progress.sql",
  "0007_bill_documents.sql", "0008_lark_mail_connection.sql",
  "0009_properties.sql", "0010_enquiry_calculator_snapshot.sql",
  "0011_lark_mail_messages.sql", "0012_opportunity_properties.sql",
  "0013_legacy_business_records.sql", "0014_lark_mail_folder_sync_state.sql"
];

test("read-only DDL fixture covers every actual migration source definition", async () => {
  const actual=[],alter=[];
  for(const filename of migrations) {
    const sql=await readFile(new URL("../../../migrations/"+filename,import.meta.url),"utf8");
    for(const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z_0-9]+)\s*\(([\s\S]*?)\n\);/gi))
      actual.push({type:"table",name:m[1],sql:m[0]});
    for(const m of sql.matchAll(/CREATE INDEX IF NOT EXISTS\s+([a-z_0-9]+)[\s\S]*?;/gi))
      actual.push({type:"index",name:m[1],sql:m[0]});
    for(const m of sql.matchAll(/CREATE TRIGGER IF NOT EXISTS\s+([a-z_0-9]+)[\s\S]*?END;/gi))
      actual.push({type:"trigger",name:m[1],sql:m[0]});
    for(const m of sql.matchAll(/ALTER TABLE\s+([a-z_0-9]+)\s+ADD COLUMN\s+([\s\S]*?);/gi))
      alter.push({table:m[1],sql:m[2]});
  }
  assert.equal(actual.length,33);
  assert.equal(alter.length,15);
  assert.deepEqual(expectedLegacyDDL, actual);
  assert.deepEqual(expectedLegacyAlterColumns,alter);
});

function simulateSchema({changeName=null,changeSql=null,changes=null}={}) {
  const sources=expectedLegacyDDL.map(row=>{
    let ddl=row.sql;
    if(row.type==="table") {
      const additions=expectedLegacyAlterColumns.filter(a=>a.table===row.name);
      if(additions.length) ddl=ddl.slice(0,-2)+",\n"+additions.map(a=>a.sql).join(",\n")+"\n);";
    }
    ddl=ddl.replace(/\bIF\s+NOT\s+EXISTS\b/gi,"");
    if (changes && Object.prototype.hasOwnProperty.call(changes,row.name)) ddl=changes[row.name];
    else if(row.name===changeName) ddl=changeSql ?? ddl.replace(/DESC/,"ASC").replace(/UNIQUE/,"");
    return {name:row.name,type:row.type,sql:ddl};
  });
  return {
    prepare(sql) {
      assert.match(sql,/^SELECT name, type, sql FROM sqlite_master WHERE name IN/);
      return {bind(...values) {
        return {async all() {
          return {results:sources.filter(source=>values.includes(source.name))};
        }};
      }};
    }
  };
}

test("matching legacy schema definitions can be confirmed with read-only SQL", async()=>{
  const result=await auditLegacyDDLIntegrity(simulateSchema());
  assert.equal(result.ddl_matches,true);
  assert.equal(result.matching_ddl,33);
  assert.deepEqual(result.ddl_mismatches,[]);
  assert.equal(result.read_only,true);
  assert.equal(result.historical_execution_proven,false);
});

test("wrong stored index definition blocks a legacy baseline claim", async()=>{
  const audit=await auditLegacyDDLIntegrity(simulateSchema({
    changeName:"lark_mail_messages_received_idx",
    changeSql:"CREATE INDEX lark_mail_messages_received_idx ON lark_mail_messages(folder_id, received_at ASC)"
  }));
  assert.equal(audit.ddl_matches,false);
  assert.ok(audit.ddl_mismatches.includes("lark_mail_messages_received_idx"));
});

test("missing column CHECK / UNIQUE clause in altered table cannot be certified", async()=>{
  const original=simulateSchema();
  const rows=expectedLegacyDDL.filter(row=>row.name==="enquiries");
  assert.equal(rows.length,1);
  const corrupt=await auditLegacyDDLIntegrity(simulateSchema({
    changeName:"enquiries",
    changeSql:rows[0].sql.replace(/CHECK\s*\(contact_consent = 1\)/,"")+
      expectedLegacyAlterColumns.filter(a=>a.table==="enquiries").map(a=>", "+a.sql).join("")
  }));
  assert.equal(corrupt.ddl_matches,false);
  assert.ok(corrupt.ddl_mismatches.includes("enquiries"));
  assert.equal(normalizeStoredSchema("CREATE INDEX IF NOT EXISTS x ON y(a DESC);"),
    normalizeStoredSchema("CREATE INDEX x ON y(a DESC)"));
});

test("unexpected extra legacy columns cannot pass exact altered-table audit", async()=>{
  const enquiry=expectedLegacyDDL.find(row=>row.name==="enquiries");
  const additions=expectedLegacyAlterColumns.filter(row=>row.table==="enquiries");
  assert.ok(enquiry);
  const withUnexpected=enquiry.sql.slice(0,-2) + ",\\n" +
    additions.map(row=>row.sql).join(",\\n") + ", surprise TEXT DEFAULT 'unknown'\\n);";
  const audit=await auditLegacyDDLIntegrity(simulateSchema({
    changeName:"enquiries",changeSql:withUnexpected
  }));
  assert.equal(audit.ddl_matches,false);
  assert.ok(audit.ddl_mismatches.includes("enquiries"));
  assert.equal(audit.historical_execution_proven,false);
});

test("live trigger discrepancies expose only the specific canonical and stored trigger definitions", async()=>{
  const name="bill_documents_capacity_before_insert";
  const unexpected="CREATE TRIGGER bill_documents_capacity_before_insert BEFORE INSERT ON bill_documents WHEN NEW.byte_size > 300000000 BEGIN SELECT RAISE(ABORT, 'EWM_BILL_STORAGE_LIMIT'); END";
  const result=await auditLegacyDDLIntegrity(simulateSchema({changeName:name,changeSql:unexpected}));
  assert.equal(result.ddl_matches,false);
  assert.deepEqual(result.ddl_mismatches,[name]);
  assert.equal(result.trigger_definitions.length,1);
  assert.equal(result.trigger_definitions[0].name,name);
  assert.equal(result.trigger_definitions[0].actual_sql,unexpected);
  assert.match(result.trigger_definitions[0].expected_sql,/bill_document_storage_usage/);
  assert.notEqual(result.trigger_definitions[0].expected_normalized,
    result.trigger_definitions[0].actual_normalized);
  assert.equal(result.read_only,true);
});

test("SQLite trigger SQL representation without IF NOT EXISTS or trailing semicolon compares as equal", async()=>{
  const ddl=expectedLegacyDDL.filter(item=>item.type==="trigger");
  assert.equal(ddl.length,3);
  for(const trigger of ddl){
    const sqliteStored=trigger.sql.replace(/\bIF\s+NOT\s+EXISTS\b/gi,"").replace(/;$/,"");
    assert.equal(normalizeStoredSchema(trigger.sql),normalizeStoredSchema(sqliteStored));
  }
});

test("three exact live D1 bill-trigger definitions are formatting-equivalent", async()=>{
  // These are the actual sqlite_master.sql texts returned by the owner
  // diagnostic on 26 Oct 2026. No Production DDL changes are needed.
  const received={
    bill_documents_capacity_before_insert:
      "CREATE TRIGGER bill_documents_capacity_before_insert BEFORE INSERT ON bill_documents WHEN (SELECT used_bytes FROM bill_document_storage_usage WHERE id=1)+NEW.byte_size > 300000000 BEGIN SELECT RAISE(ABORT,'EWM_BILL_STORAGE_LIMIT'); END",
    bill_documents_usage_after_insert:
      "CREATE TRIGGER bill_documents_usage_after_insert AFTER INSERT ON bill_documents BEGIN UPDATE bill_document_storage_usage SET used_bytes=used_bytes+NEW.byte_size WHERE id=1; END",
    bill_documents_usage_after_delete:
      "CREATE TRIGGER bill_documents_usage_after_delete AFTER DELETE ON bill_documents BEGIN UPDATE bill_document_storage_usage SET used_bytes=MAX(0,used_bytes-OLD.byte_size) WHERE id=1; END"
  };
  for (const [name, storedSql] of Object.entries(received)) {
    const expected=expectedLegacyDDL.find(item=>item.name===name);
    assert.ok(expected, "canonical bill trigger missing: "+name);
    assert.equal(normalizeStoredSchema(storedSql),normalizeStoredSchema(expected.sql),
      name+" must match despite optional IF NOT EXISTS and spacing");
  }
  const result=await auditLegacyDDLIntegrity(simulateSchema({changes:received}));
  assert.equal(result.ddl_matches,true);
  assert.equal(result.matching_ddl,33);
  assert.deepEqual(result.ddl_mismatches,[]);
  assert.deepEqual(result.trigger_definitions,[]);
  assert.equal(result.historical_execution_proven,false);
});

test("token normalizer preserves semantic operators, string literals and identifiers",()=>{
  assert.notEqual(normalizeStoredSchema("CREATE INDEX x ON t(a + b)"),
    normalizeStoredSchema("CREATE INDEX x ON t(a - b)"));
  assert.notEqual(normalizeStoredSchema("CREATE TABLE x(c TEXT DEFAULT 'A + B')"),
    normalizeStoredSchema("CREATE TABLE x(c TEXT DEFAULT 'A+B')"));
  assert.notEqual(normalizeStoredSchema("CREATE TABLE x(c TEXT CHECK(c='IF NOT EXISTS'))"),
    normalizeStoredSchema("CREATE TABLE x(c TEXT CHECK(c='if not exists'))"));
  assert.notEqual(normalizeStoredSchema('CREATE TABLE x("A B" TEXT)'),
    normalizeStoredSchema('CREATE TABLE x("AB" TEXT)'));
  assert.equal(normalizeStoredSchema("CREATE INDEX IF NOT EXISTS x ON t(a + b);"),
    normalizeStoredSchema("create index x on t (a+b)"));
  assert.equal(normalizeStoredSchema("CREATE TRIGGER IF NOT EXISTS x AFTER DELETE ON t BEGIN UPDATE a SET n = n - OLD.n; END;"),
    normalizeStoredSchema("CREATE TRIGGER x AFTER DELETE ON t BEGIN UPDATE a SET n=n-OLD.n;END"));
});

test("the owner-only schema route exposes the audit but does not enable any schema write", async()=>{
  const code=await readFile(new URL("../../../functions/api/crm/section2-schema.ts",import.meta.url),"utf8");
  assert.match(code,/auditLegacyDDLIntegrity/);
  assert.match(code,/requireOwner/);
  assert.match(code,/onRequestGet/);
  assert.doesNotMatch(code,/onRequestPost|db\.batch|\.run\(|\.exec\(/);
});
