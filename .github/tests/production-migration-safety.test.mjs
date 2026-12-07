import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {inspectMigrationSafety} from "../../functions/production-migration-safety.mjs";

const history={state:"migrations_pending",history:{applied_count:16,latest:"0016_assessment_reports.sql"}};
const triggers=[
 "bill_documents_capacity_before_insert",
 "bill_documents_usage_after_insert",
 "bill_documents_usage_after_delete"
];
const normal={
 people:{total:3},
 properties:{total:2,orphan_people:0},
 opportunities:{total:2,orphan_people:0,orphan_properties:0},
 bills:{total:1,declared_bytes:2800,stored_bytes:2800,mismatched_sizes:0,unsupported_types:0,invalid_sizes:0,invalid_sha_lengths:0,orphan_enquiries:0},
 storage:{rows:1,recorded_bytes:2800,invalid_rows:0}
};
const db=(override={},objects=triggers,fail=false,opportunityColumns=["id","person_id","property_id"])=>{
 const data={...normal,...override};
 return {prepare(sql){
   assert.match(sql,/^SELECT /,"read-only SQL only");
   if(fail)throw Error("query unavailable");
   if(sql.includes("sqlite_master"))return {all:async()=>({results:objects.map(name=>({name}))})};
   if(sql.includes("pragma_table_info"))return {all:async()=>({results:opportunityColumns.map(name=>({name}))})};
   const which=
     sql.includes("FROM bill_document_storage_usage")?"storage":
     sql.includes("FROM bill_documents")?"bills":
     sql.includes("FROM opportunities")?"opportunities":
     sql.includes("FROM properties")?"properties":
     sql.includes("FROM people")?"people":null;
   if(!which)throw Error("Unknown query in migration safety fixture");
   return {first:async()=>data[which]};
 }};
};
test("baseline with consistent totals remains blocked pending a verified backup",async()=>{
 const report=await inspectMigrationSafety(db(),history);
 assert.equal(report.state,"aggregate_checks_clear_backup_required");
 assert.equal(report.release_authorized,false);
 assert.equal(report.backup_verified,false);
 assert.equal(report.bill_sha256_bytes_independently_verified,false);
 assert.equal(report.restore_bookmark_verified,false);
 assert.equal(report.data.bills.stored_bytes,2800);
 assert.equal(report.expected_customer_backfill_rows,3);
 assert.equal(report.expected_property_links,2);
 assert.equal(report.expected_opportunity_links,2);
 assert.deepEqual(report.anomalies,[]);
});
test("partial customer migration is detected without disclosing records",async()=>{
 const report=await inspectMigrationSafety(db({},[...triggers,"customers","bill_documents_v2"],false,["id","person_id","customer_id"]),history);
 assert.equal(report.state,"manual_reconciliation_required");
 assert.ok(report.anomalies.includes("unexpected_partial_migration_objects"));
 assert.ok(report.anomalies.includes("unexpected_customer_id_column"));
 assert.deepEqual(report.partial_objects,["customers","bill_documents_v2"]);
});
test("bill size and storage usage discrepancies block migration",async()=>{
 const report=await inspectMigrationSafety(db({
   bills:{...normal.bills,stored_bytes:2799,mismatched_sizes:1},
   storage:{...normal.storage,recorded_bytes:2700}
 }),history);
 assert.equal(report.state,"manual_reconciliation_required");
 assert.ok(report.anomalies.includes("bill_file_byte_count_mismatch"));
 assert.ok(report.anomalies.includes("bill_usage_counter_mismatch"));
});
test("orphan customer links and missing triggers stop migration",async()=>{
 const report=await inspectMigrationSafety(db({
   properties:{total:2,orphan_people:1},
   opportunities:{total:2,orphan_people:1,orphan_properties:1},
   bills:{...normal.bills,orphan_enquiries:1}
 },triggers.slice(1)),history);
 assert.equal(report.state,"manual_reconciliation_required");
 for(const name of ["missing_original_bill_triggers","orphan_properties",
 "orphan_opportunity_people","orphan_opportunity_properties","orphan_bill_enquiries"])
  assert.ok(report.anomalies.includes(name),name);
});
test("unknown migration history never runs even read-only record queries",async()=>{
 const safety=await inspectMigrationSafety({prepare(){throw Error("must not inspect");}},{
  state:"history_diverged",history:{applied_count:16,latest:"unknown.sql"}
 });
 assert.equal(safety.state,"history_not_eligible");
 assert.equal(safety.data,null);
});
test("database query errors fail closed with no personal data",async()=>{
 const report=await inspectMigrationSafety(db({},triggers,true),history);
 assert.equal(report.state,"aggregate_check_unavailable");
 assert.equal(report.data,null);
 assert.equal(report.release_authorized,false);
});
test("public release endpoint and owner display remain non-mutating",async()=>{
 const route=await readFile(new URL("../../functions/api/crm/production-release-preflight.ts",import.meta.url),"utf8");
 const display=await readFile(new URL("../../crm/setup/production-release.js",import.meta.url),"utf8");
 assert.match(route,/requireOwner\(request,env\)/);
 assert.match(route,/hostname\.toLowerCase\(\)!=="energywithmark\.com\.au"/);
 assert.match(route,/inspectMigrationSafety\(env\.DB,observation\)/);
 assert.match(route,/no_migration_execution:true/);
 assert.match(route,/no_personal_data_returned:true/);
 assert.match(display,/renderMigrationSafety\(payload\?\.migration_safety\)/);
 assert.match(display,/safetySummary\.textContent/);
 assert.doesNotMatch(display,/innerHTML\s*=/);
 assert.doesNotMatch(display,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
});
