import test from "node:test";
import assert from "node:assert/strict";
import {APPROVED_FILES,PREVIEW_ID,PRODUCTION_ID,PRODUCTION_NAME,gitBlobHash,verifyProductionMigrationInventory,validateProductionLocalFiles} from "../scripts/validate-production-d1.mjs";
const cfg={d1_databases:[{binding:"DB",database_name:PRODUCTION_NAME,database_id:PRODUCTION_ID}]};
const names=APPROVED_FILES.map(x=>x.name);
const blobs=Object.fromEntries(APPROVED_FILES.map(x=>[x.name,x.blob]));
test("all 37 recognised production migration files match exact pinned Git contents locally",()=>{
 const x=validateProductionLocalFiles();
 assert.equal(x.sql_files,37);
 assert.equal(x.observed_history_expected,37);
 assert.equal(x.sql_execution_authorized,false);
 assert.equal(x.recorded_baseline_expected,16);
 assert.equal(x.mutations_performed,false);
 assert.equal(x.remote_db_checked,false);
});
test("reject Preview, wrong name, or wrong binding",()=>{
 for(const wrong of [{database_id:PREVIEW_ID},{database_name:"ewm-business-crm-preview"},{binding:"BAD"}])
  assert.throws(()=>verifyProductionMigrationInventory({d1_databases:[{...cfg.d1_databases[0],...wrong}]},names,blobs),/Safe stop/);
});
test("reject modified, reordered or extra SQL",()=>{
 assert.throws(()=>verifyProductionMigrationInventory(cfg,names.slice(0,-1),blobs),/Safe stop/);
 assert.throws(()=>verifyProductionMigrationInventory(cfg,[names[1],names[0],...names.slice(2)],blobs),/Safe stop/);
 assert.throws(()=>verifyProductionMigrationInventory(cfg,[...names,"0038_unreviewed.sql"],blobs),/Safe stop/);
 for(const i of [0,24,28,36]){
  const changed={...blobs,[names[i]]:"0000000000000000000000000000000000000000"};
  assert.throws(()=>verifyProductionMigrationInventory(cfg,names,changed),/SQL content changed/);
 }
});
test("file hash changes with SQL bytes",()=>{
 assert.notEqual(gitBlobHash(Buffer.from("SELECT 1;")),gitBlobHash(Buffer.from("SELECT 2;")));
});

test("observed history matches engine but does not enlarge executable SQL authority",async()=>{
 const {ALL_NAMES,LAST_APPROVED,verifiedSqlPlan,inspectOrderedHistory}=await import("../../functions/production-migration-engine.mjs");
 assert.deepEqual(names,ALL_NAMES);
 assert.equal(LAST_APPROVED,29);
 assert.equal(inspectOrderedHistory(names).completed,true);
 assert.equal(inspectOrderedHistory([...names,"0038_unreviewed.sql"]).ready,false);
 await assert.rejects(()=>verifiedSqlPlan(29),/Migration index refused/);
 await assert.rejects(()=>verifiedSqlPlan(36),/Migration index refused/);
});
