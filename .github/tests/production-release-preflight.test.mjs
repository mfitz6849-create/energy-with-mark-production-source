import test from "node:test";
import assert from "node:assert/strict";
import {RELEASE_MIGRATIONS,RELEASE_TABLES,observeProductionReleaseInventory} from "../../functions/production-release-preflight.mjs";
function dbWith(migrationNames, tableNames, fail){
  return {prepare(sql){
    assert.match(sql,/^SELECT /);
    return {async all(){
      if(fail==="metadata"&&sql.includes("sqlite_master"))throw Error("db unavailable");
      if(fail==="history"&&sql.includes("d1_migrations ORDER"))throw Error("no history");
      if(sql.includes("sqlite_master"))return {results:tableNames.map(name=>({name}))};
      if(sql.includes("d1_migrations ORDER"))return {results:migrationNames.map(name=>({name}))};
      throw Error("Unexpected query");
    }};
  }};
}
test("migration release inventory is immutable, sequential and includes protected data rewrites",()=>{
 assert.equal(RELEASE_MIGRATIONS.length,37);
 assert.equal(RELEASE_MIGRATIONS[23],"0024_customer_relationships.sql");
 assert.equal(RELEASE_MIGRATIONS[24],"0025_bill_document_heic.sql");
 assert.deepEqual(RELEASE_MIGRATIONS.slice(29),["0030_campaign_approval_queue_indexes.sql","0031_campaign_approval_limits.sql","0032_owner_business_research_intake.sql","0033_mailbox_triage_owner_mail.sql","0034_customer_proposal_presentation.sql","0035_acquisition_engagement_tracking.sql","0036_social_native_schedule_receipts.sql","0037_d1_daily_row_read_hotpath_indexes.sql"]);
 assert.ok(Object.isFrozen(RELEASE_MIGRATIONS));
});
test("a known first-16 schema reports twenty-one pending names and risky data migrations",async()=>{
 const d=dbWith(RELEASE_MIGRATIONS.slice(0,16),["d1_migrations",...RELEASE_TABLES.slice(0,5)]);
 const x=await observeProductionReleaseInventory(d);
 assert.equal(x.state,"migrations_pending");
 assert.equal(x.history.applied_count,16);
 assert.equal(x.history.pending_names.length,21);
 assert.deepEqual(x.critical_data_migrations_pending,["0024_customer_relationships.sql","0025_bill_document_heic.sql"]);
});
test("ledger missing means unknown, never claim no migrations",async()=>{
 const x=await observeProductionReleaseInventory(dbWith([],RELEASE_TABLES));
 assert.equal(x.state,"history_missing");
 assert.equal(x.history.pending_names,null);
});
test("wrong migration history fails closed",async()=>{
 const names=[...RELEASE_MIGRATIONS.slice(0,16)];names[5]="unknown_migration.sql";
 const x=await observeProductionReleaseInventory(dbWith(names,["d1_migrations",...RELEASE_TABLES]));
 assert.equal(x.state,"history_diverged");
 assert.equal(x.history.pending_names,null);
});
test("an existing 0027 Production reports all remaining migrations pending",async()=>{
 const x=await observeProductionReleaseInventory(dbWith(RELEASE_MIGRATIONS.slice(0,27),["d1_migrations",...RELEASE_TABLES]));
 assert.equal(x.state,"migrations_pending");
 assert.deepEqual(x.history.pending_names,RELEASE_MIGRATIONS.slice(27));
 assert.deepEqual(x.critical_data_migrations_pending,[]);
});
test("an existing 0028 Production reports the remaining approved migrations pending",async()=>{
 const x=await observeProductionReleaseInventory(dbWith(RELEASE_MIGRATIONS.slice(0,28),["d1_migrations",...RELEASE_TABLES]));
 assert.equal(x.state,"migrations_pending");
 assert.deepEqual(x.history.pending_names,RELEASE_MIGRATIONS.slice(28));
 assert.deepEqual(x.critical_data_migrations_pending,[]);
});
test("complete names are only an observation, not release approval",async()=>{
 const x=await observeProductionReleaseInventory(dbWith(RELEASE_MIGRATIONS,["d1_migrations",...RELEASE_TABLES]));
 assert.equal(x.state,"history_observed_not_certified");
 assert.equal(x.history.pending_names.length,0);
});
test("failed read-only queries return unavailable",async()=>{
 const names=["d1_migrations",...RELEASE_TABLES];
 assert.equal((await observeProductionReleaseInventory(dbWith([],names,"metadata"))).state,"unavailable");
 assert.equal((await observeProductionReleaseInventory(dbWith([],names,"history"))).state,"history_unavailable");
});

test("an unrecognised entry after the complete history still fails closed",async()=>{
 const names=[...RELEASE_MIGRATIONS,"0038_unrecognised.sql"];
 const x=await observeProductionReleaseInventory(dbWith(names,["d1_migrations",...RELEASE_TABLES]));
 assert.equal(x.state,"history_diverged");
 assert.equal(x.history.pending_names,null);
});

test("known migration names in the wrong order fail closed", async () => {
  const names = [...RELEASE_MIGRATIONS];
  [names[30], names[31]] = [names[31], names[30]];
  const result = await observeProductionReleaseInventory(dbWith(names, ["d1_migrations", ...RELEASE_TABLES]));
  assert.equal(result.state, "history_diverged");
  assert.equal(result.history.pending_names, null);
});

test("preflight issues two metadata-only reads and stops after one when the ledger is absent", async () => {
  for (const hasLedger of [true, false]) {
    const tableNames = hasLedger ? ["d1_migrations", ...RELEASE_TABLES] : RELEASE_TABLES;
    const source = dbWith(RELEASE_MIGRATIONS, tableNames);
    const queries = [];
    await observeProductionReleaseInventory({
      prepare(sql) {
        queries.push(sql);
        return source.prepare(sql);
      },
    });
    assert.match(queries[0], /^SELECT name FROM sqlite_master WHERE type='table' AND name IN \(/);
    assert.deepEqual(queries.slice(1), hasLedger ? ["SELECT name FROM d1_migrations ORDER BY id"] : []);
  }
});
