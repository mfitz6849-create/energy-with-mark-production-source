import test from "node:test";
import assert from "node:assert/strict";
import {inspectPostMigrationIntegrity} from "../../functions/production-postmigration-integrity.mjs";
const complete={state:"history_observed_not_certified",history:{
 applied_count:37,latest:"0037_d1_daily_row_read_hotpath_indexes.sql",pending_names:[]
}};
const tables=[
 "people","properties","opportunities","enquiries","bill_documents",
 "bill_document_storage_usage","customers","customer_contacts","customer_properties",
 "customer_relationship_events","acquisition_campaigns","acquisition_prospects",
 "acquisition_outreach_drafts","acquisition_outreach_deliveries",
 "social_content_batches","social_creatives","social_variants","social_batches",
 "anonymous_analytics_daily_counts","anonymous_analytics_event_receipts",
 "owner_unavailability_blocks"
];
const indexes=["acquisition_prospects_sector_summary_idx","acquisition_events_prospect_type_idx","acquisition_prospects_contact_email_lower_idx","acquisition_outreach_sent_prospect_idx"];
const triggers=[
 "bill_documents_capacity_before_insert","bill_documents_usage_after_insert",
 "bill_documents_usage_after_delete","people_customer_bootstrap_after_insert",
 "properties_customer_bootstrap_after_insert","opportunities_customer_bootstrap_after_insert"
];
function fixture({bad="",missing="",fails=false}={}){
 return {prepare(sql){
  assert.match(sql,/^SELECT /,"No Production write statements");
  if(fails)throw Error("D1 unavailable");
  if(sql.includes("sqlite_master"))return {all:async()=>({results:[
    ...tables.filter(x=>x!==missing).map(name=>({name,type:"table"})),
    ...triggers.filter(x=>x!==missing).map(name=>({name,type:"trigger"})),
    ...indexes.filter(x=>x!==missing).map(name=>({name,type:"index"}))
  ]})};
  return {first:async()=>{
    if(sql.includes("COUNT(*) AS files"))return {
      files:1,declared_bytes:2048,actual_bytes:bad==="bill_file_size_mismatch"?2047:2048,mismatches:bad==="bill_file_size_mismatch"?1:0,orphans:0
    };
    if(sql.includes("COUNT(*) AS rows"))return {rows:1,accounted_bytes:2048};
    return {total:sql.includes("NOT EXISTS")&&bad==="missing_people_contacts"&&sql.includes("customer_contacts")?1:0};
  }};
 }};
}
test("current 27-migration Production cannot accidentally pass a 37-migration postflight",async()=>{
 const a=await inspectPostMigrationIntegrity({prepare(){throw Error("must not query");}},{
  state:"migrations_pending",history:{applied_count:27,latest:"0027_lark_mail_review_decisions.sql",pending_names:["0028_acquisition_sector_summary_indexes.sql"]}
 });
 assert.equal(a.state,"not_at_37_migrations");assert.equal(a.release_certified,false);
});
test("37 migration ledger, indexes, and clean aggregates remain pending live workflow acceptance",async()=>{
 const a=await inspectPostMigrationIntegrity(fixture(),complete);
 assert.equal(a.state,"post_migration_checks_clear_release_tests_pending");
 assert.equal(a.required_tables_found,21);
 assert.equal(a.required_triggers_found,6);
 assert.equal(a.required_indexes_found,4);
 assert.equal(a.release_certified,false);
 assert.equal(a.outbound_activated,false);
 assert.equal(a.file_hashes_independently_verified,false);
});
test("missing tables, triggers, indexes or bill/customer triggers fail closed",async()=>{
 for(const missing of ["customers","social_creatives","bill_documents_usage_after_insert","acquisition_prospects_sector_summary_idx"]){
  const a=await inspectPostMigrationIntegrity(fixture({missing}),complete);
  assert.equal(a.state,"schema_incomplete");assert.equal(a.release_certified,false);
  assert.ok(a.missing_tables.includes(missing)||a.missing_triggers.includes(missing)||a.missing_indexes.includes(missing));
 }
});
test("missing customer links and incorrect bill byte counts are rejected",async()=>{
 for(const bad of ["missing_people_contacts","bill_file_size_mismatch"]){
  const a=await inspectPostMigrationIntegrity(fixture({bad}),complete);
  assert.equal(a.state,"post_migration_integrity_blocked");
  assert.ok(a.problems.length>0);
 }
});
test("missing read-only metadata or data results never certify a release",async()=>{
 const a=await inspectPostMigrationIntegrity(fixture({fails:true}),complete);
 assert.equal(a.state,"post_migration_check_unavailable");
 assert.equal(a.release_certified,false);
});
