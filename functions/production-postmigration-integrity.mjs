// Read-only post-migration release evidence for owner-only Production D1.
// Database-wide aggregate checks, never identifiers, bill bytes or customer rows.
// A clean result is NOT consent, outbound activation or operational acceptance.
const REQUIRED_TABLES=Object.freeze([
 "people","properties","opportunities","enquiries","bill_documents",
 "bill_document_storage_usage","customers","customer_contacts","customer_properties",
 "customer_relationship_events","acquisition_campaigns","acquisition_prospects",
 "acquisition_outreach_drafts","acquisition_outreach_deliveries",
 "social_content_batches","social_creatives","social_variants","social_batches",
 "anonymous_analytics_daily_counts","anonymous_analytics_event_receipts",
 "owner_unavailability_blocks"
]);
const REQUIRED_INDEXES=Object.freeze(["acquisition_prospects_sector_summary_idx","acquisition_events_prospect_type_idx","acquisition_prospects_contact_email_lower_idx","acquisition_outreach_sent_prospect_idx"]);
const REQUIRED_TRIGGERS=Object.freeze([
 "bill_documents_capacity_before_insert","bill_documents_usage_after_insert",
 "bill_documents_usage_after_delete","people_customer_bootstrap_after_insert",
 "properties_customer_bootstrap_after_insert","opportunities_customer_bootstrap_after_insert"
]);
const schemaSQL="SELECT name,type FROM sqlite_master WHERE (type IN ('table','trigger','index')) AND name NOT LIKE 'sqlite_%'";
const QUERIES=Object.freeze({
 missing_people_customers:"SELECT COUNT(*) AS total FROM people p WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id='customer:'||p.id)",
 missing_people_contacts:"SELECT COUNT(*) AS total FROM people p WHERE NOT EXISTS (SELECT 1 FROM customer_contacts cc WHERE cc.person_id=p.id AND cc.customer_id='customer:'||p.id AND cc.is_primary=1)",
 missing_property_links:"SELECT COUNT(*) AS total FROM properties prop WHERE NOT EXISTS (SELECT 1 FROM customer_properties cp WHERE cp.property_id=prop.id AND cp.customer_id='customer:'||prop.person_id)",
 unlinked_opportunities:"SELECT COUNT(*) AS total FROM opportunities o WHERE o.customer_id IS NULL OR NOT EXISTS (SELECT 1 FROM customers c WHERE c.id=o.customer_id)",
 invalid_customer_contacts:"SELECT COUNT(*) AS total FROM customer_contacts cc WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id=cc.customer_id) OR NOT EXISTS (SELECT 1 FROM people p WHERE p.id=cc.person_id)",
 invalid_customer_properties:"SELECT COUNT(*) AS total FROM customer_properties cp WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id=cp.customer_id) OR NOT EXISTS (SELECT 1 FROM properties p WHERE p.id=cp.property_id)",
 bill_integrity:"SELECT COUNT(*) AS files, COALESCE(SUM(byte_size),0) AS declared_bytes, COALESCE(SUM(length(file_bytes)),0) AS actual_bytes, COALESCE(SUM(CASE WHEN byte_size!=length(file_bytes) THEN 1 ELSE 0 END),0) AS mismatches, COALESCE(SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM enquiries e WHERE e.id=bill_documents.enquiry_id) THEN 1 ELSE 0 END),0) AS orphans FROM bill_documents",
 bill_usage:"SELECT COUNT(*) AS rows, COALESCE(SUM(used_bytes),0) AS accounted_bytes FROM bill_document_storage_usage"
});
const safe=(value)=>{
 if(typeof value==="string" && /^\d+$/.test(value))value=Number(value);
 if(!Number.isSafeInteger(value)||value<0)throw Error("invalid_aggregate");
 return value;
};
const blocked=(state,problems=[])=>({
 state,scope:"read_only_post_migration_aggregate_checks",
 release_certified:false,outbound_activated:false,backup_or_restore_tested:false,
 file_hashes_independently_verified:false,problems
});
export async function inspectPostMigrationIntegrity(db,inventory){
 const history=inventory?.history;
 if(!history || history.applied_count!==37 ||
    history.latest!=="0037_d1_daily_row_read_hotpath_indexes.sql" ||
    !Array.isArray(history.pending_names)||history.pending_names.length!==0 ||
    !["history_observed_not_certified","objects_missing"].includes(inventory?.state))
  return blocked("not_at_37_migrations");
 try{
  const schema=await db.prepare(schemaSQL).all();
  if(!Array.isArray(schema?.results))throw Error("schema_unavailable");
  const tables=new Set(schema.results.filter(r=>r.type==="table").map(r=>r.name));
  const triggers=new Set(schema.results.filter(r=>r.type==="trigger").map(r=>r.name));
  const indexes=new Set(schema.results.filter(r=>r.type==="index").map(r=>r.name));
  const missing_tables=REQUIRED_TABLES.filter(x=>!tables.has(x));
  const missing_triggers=REQUIRED_TRIGGERS.filter(x=>!triggers.has(x));
  const missing_indexes=REQUIRED_INDEXES.filter(x=>!indexes.has(x));
  if(missing_tables.length||missing_triggers.length||missing_indexes.length)
   return {...blocked("schema_incomplete",["missing_tables_triggers_or_indexes"]),missing_tables,missing_triggers,missing_indexes};
  const aggregates={};
  for(const [name,sql] of Object.entries(QUERIES)){
   const result=await db.prepare(sql).first();
   if(!result || typeof result!=="object")throw Error("aggregate_missing");
   aggregates[name]=Object.fromEntries(Object.entries(result).map(([k,v])=>[k,safe(v)]));
  }
  const problems=[];
  for(const key of [
   "missing_people_customers","missing_people_contacts","missing_property_links",
   "unlinked_opportunities","invalid_customer_contacts","invalid_customer_properties"
  ])if(aggregates[key].total!==0)problems.push(key);
  const bill=aggregates.bill_integrity,usage=aggregates.bill_usage;
  if(bill.mismatches!==0||bill.declared_bytes!==bill.actual_bytes)
    problems.push("bill_file_size_mismatch");
  if(bill.orphans!==0)problems.push("bill_orphan_enquiries");
  if(usage.rows!==1||usage.accounted_bytes!==bill.declared_bytes)
    problems.push("bill_storage_counter_mismatch");
  return {
   ...blocked(problems.length?"post_migration_integrity_blocked":"post_migration_checks_clear_release_tests_pending",problems),
   observed_migrations:37,required_tables_found:REQUIRED_TABLES.length,
   required_triggers_found:REQUIRED_TRIGGERS.length,required_indexes_found:REQUIRED_INDEXES.length,aggregates,
   note:"Schema and aggregates only. Requires real Pages, Worker, consent/provider and business-flow acceptance. No writes made."
  };
 }catch{
  return blocked("post_migration_check_unavailable",["read_only_query_failed"]);
 }
}
