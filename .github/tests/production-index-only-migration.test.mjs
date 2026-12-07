import test from "node:test";
import assert from "node:assert/strict";
import {isIndexOnlyMigration,inspectIndexOnlySchema,INDEX_ONLY_MIGRATION,INDEX_ONLY_NAMES}
 from "../../functions/index-only-migration-policy.mjs";
import {readFile} from "node:fs/promises";

const tables=[
 {type:"table",name:"acquisition_prospects",tbl_name:"acquisition_prospects",sql:"CREATE TABLE acquisition_prospects (id TEXT PRIMARY KEY)"},
 {type:"table",name:"acquisition_events",tbl_name:"acquisition_events",sql:"CREATE TABLE acquisition_events (id TEXT PRIMARY KEY)"}
];
const existing=[
 {type:"index",name:INDEX_ONLY_NAMES[0],tbl_name:"acquisition_prospects",sql:"CREATE INDEX acquisition_prospects_sector_summary_idx ON acquisition_prospects(sector, contact_email, contact_basis, id) WHERE contact_suppressed=0 AND status<>'disqualified'"},
 {type:"index",name:INDEX_ONLY_NAMES[1],tbl_name:"acquisition_events",sql:"CREATE INDEX acquisition_events_prospect_type_idx ON acquisition_events(prospect_id, event_type)"}
];

test("index-only exception applies exclusively to fully ordered 0028",()=>{
 assert.equal(isIndexOnlyMigration({ready:true,applied:27,next:INDEX_ONLY_MIGRATION}),true);
 for(const state of [
  {ready:true,applied:26,next:"0027_lark_mail_review_decisions.sql"},
  {ready:true,applied:27,next:"0028_wrong.sql"},
  {ready:false,applied:27,next:INDEX_ONLY_MIGRATION},
  {ready:true,applied:28,next:null}
 ])assert.equal(isIndexOnlyMigration(state),false);
});

test("additive index preflight permits existing business records without querying or mutating them",()=>{
 assert.equal(inspectIndexOnlySchema(tables).ready,true);
 assert.equal(inspectIndexOnlySchema([...tables,...existing]).ready,true);
 assert.deepEqual(inspectIndexOnlySchema([...tables,...existing],true),{ready:true,reason:null});
 assert.equal(inspectIndexOnlySchema(tables,true).reason,"index_migration_index_missing");
});

test("missing tables, wrong index types or altered definitions stop deployment",()=>{
 assert.equal(inspectIndexOnlySchema(tables.slice(0,1)).reason,"index_migration_required_tables_missing");
 assert.equal(inspectIndexOnlySchema(null).reason,"index_migration_schema_unavailable");
 assert.equal(inspectIndexOnlySchema([...tables,{...existing[0],sql:"CREATE INDEX acquisition_prospects_sector_summary_idx ON acquisition_prospects(sector)"}]).reason,
 "index_migration_existing_definition_conflict");
 assert.equal(inspectIndexOnlySchema([...tables,{...existing[1],type:"table"}]).reason,
 "index_migration_existing_definition_conflict");
 assert.equal(inspectIndexOnlySchema([...tables,{...existing[1],tbl_name:"unrelated_table"}]).reason,
 "index_migration_existing_definition_conflict");
});

test("production owner route preserves owner check, primary bookmark and transactional ledger",async()=>{
 const route=await readFile(new URL("../../functions/api/crm/production-migrations.ts",import.meta.url),"utf8");
 assert.match(route,/requireOwner\(request,env\)/);
 assert.match(route,/if\(isIndexOnlyMigration\(state\)\)/);
 assert.match(route,/if\(!row\|\|Object\.values\(row\)\.some\(x=>x!==0\)\)/);
 assert.match(route,/inspectIndexOnlySchema\(metadata\.results,true\)/);
 assert.match(route,/d1_recovery_bookmark_not_observed/);
 assert.match(route,/await env\.DB\.batch\(queries\)/);
 assert.match(route,/INSERT INTO d1_migrations \(name\) VALUES \(\?\)/);
 assert.doesNotMatch(route,/DELETE FROM acquisition_prospects|DROP TABLE acquisition_events/);
});
