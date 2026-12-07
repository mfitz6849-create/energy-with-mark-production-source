import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {INBOX_REPLY_INDEX_MIGRATION,isInboxReplyIndexMigration,inspectInboxReplyIndexSchema,INBOX_REPLY_INDEX_NAMES}
 from "../../functions/inbox-reply-index-migration-policy.mjs";
const tables=[
 {type:"table",name:"acquisition_prospects"},
 {type:"table",name:"acquisition_outreach_deliveries"}
];
const indexes=[
 {type:"index",name:INBOX_REPLY_INDEX_NAMES[0],tbl_name:"acquisition_prospects",
  sql:"CREATE INDEX acquisition_prospects_contact_email_lower_idx ON acquisition_prospects(lower(contact_email))"},
 {type:"index",name:INBOX_REPLY_INDEX_NAMES[1],tbl_name:"acquisition_outreach_deliveries",
  sql:"CREATE INDEX acquisition_outreach_sent_prospect_idx ON acquisition_outreach_deliveries(prospect_id, sent_at) WHERE status='sent' AND sent_at IS NOT NULL"}
];
test("only confirmed 0028 Production ledger may enter additive index-only 0029",()=>{
 assert.equal(isInboxReplyIndexMigration({ready:true,applied:28,next:INBOX_REPLY_INDEX_MIGRATION}),true);
 for(const value of [
  {ready:true,applied:27,next:INBOX_REPLY_INDEX_MIGRATION},
  {ready:true,applied:28,next:"0029_wrong.sql"},
  {ready:false,applied:28,next:INBOX_REPLY_INDEX_MIGRATION},
  {ready:true,applied:29,next:null}
 ])assert.equal(isInboxReplyIndexMigration(value),false);
});
test("source tables, index names and definitions must match exactly",()=>{
 assert.deepEqual(inspectInboxReplyIndexSchema(tables),{ready:true,reason:null});
 assert.deepEqual(inspectInboxReplyIndexSchema([...tables,...indexes],true),{ready:true,reason:null});
 assert.equal(inspectInboxReplyIndexSchema(tables,true).reason,"inbox_index_missing");
 assert.equal(inspectInboxReplyIndexSchema(tables.slice(0,1)).reason,"inbox_index_required_tables_missing");
 assert.equal(inspectInboxReplyIndexSchema([...tables,{...indexes[1],sql:"CREATE INDEX acquisition_outreach_sent_prospect_idx ON acquisition_outreach_deliveries(sent_at)"}]).reason,"inbox_index_existing_definition_conflict");
 assert.equal(inspectInboxReplyIndexSchema(null).reason,"inbox_index_schema_unavailable");
});
test("owner route pins 0029 preflight and verifies transaction and bookmark",async()=>{
 const source=await readFile(new URL("../../functions/api/crm/production-migrations.ts",import.meta.url),"utf8");
 assert.ok(source.includes("requireOwner(request,env)"));
 assert.ok(source.includes("isInboxReplyIndexMigration(state)"));
 assert.ok(source.includes("inspectIndexOnlySchema(metadata.results,true)"));
 assert.ok(source.includes("prior_index_migration_unverified"));
 assert.ok(source.includes("'acquisition_events_prospect_type_idx'"));
 assert.ok(source.includes("'acquisition_prospects_sector_summary_idx'"));
 assert.ok(source.includes("inspectInboxReplyIndexSchema(metadata.results)"));
 assert.ok(source.includes("inspectInboxReplyIndexSchema(metadata.results,true)"));
 assert.ok(source.includes("d1_recovery_bookmark_not_observed"));
 assert.ok(source.includes("await env.DB.batch(queries)"));
 assert.ok(source.includes("INSERT INTO d1_migrations (name) VALUES (?)"));
 assert.ok(!source.includes("DELETE FROM acquisition_prospects"));
});
