// Production D1 migration 0024/0025 READ-ONLY, owner-authenticated aggregate checks.
// Never return personal identifiers, bill bodies, file bytes or customer-row details.
// This report is NOT a backup and never authorises a migration.
const METADATA = "SELECT type, name FROM sqlite_master WHERE (type='table' AND name IN ('customers','customer_contacts','customer_properties','customer_relationship_events','bill_documents_v2')) OR (type='trigger' AND name IN ('bill_documents_capacity_before_insert','bill_documents_usage_after_insert','bill_documents_usage_after_delete'))";
const OPPORTUNITY_COLUMNS = "SELECT name FROM pragma_table_info('opportunities')";
const AGGREGATES = Object.freeze({
  people: "SELECT COUNT(*) AS total FROM people",
  properties: "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM people p WHERE p.id=properties.person_id) THEN 1 ELSE 0 END),0) AS orphan_people FROM properties",
  opportunities: "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM people p WHERE p.id=opportunities.person_id) THEN 1 ELSE 0 END),0) AS orphan_people, COALESCE(SUM(CASE WHEN property_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM properties p WHERE p.id=opportunities.property_id) THEN 1 ELSE 0 END),0) AS orphan_properties FROM opportunities",
  bills: "SELECT COUNT(*) AS total, COALESCE(SUM(byte_size),0) AS declared_bytes, COALESCE(SUM(length(file_bytes)),0) AS stored_bytes, COALESCE(SUM(CASE WHEN length(file_bytes) != byte_size THEN 1 ELSE 0 END),0) AS mismatched_sizes, COALESCE(SUM(CASE WHEN mime_type NOT IN ('application/pdf','image/jpeg','image/png','image/webp') THEN 1 ELSE 0 END),0) AS unsupported_types, COALESCE(SUM(CASE WHEN byte_size < 1 OR byte_size > 1800000 THEN 1 ELSE 0 END),0) AS invalid_sizes, COALESCE(SUM(CASE WHEN length(sha256) != 64 THEN 1 ELSE 0 END),0) AS invalid_sha_lengths, COALESCE(SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM enquiries e WHERE e.id=bill_documents.enquiry_id) THEN 1 ELSE 0 END),0) AS orphan_enquiries FROM bill_documents",
  storage: "SELECT COUNT(*) AS rows, COALESCE(SUM(used_bytes),0) AS recorded_bytes, COALESCE(SUM(CASE WHEN id != 1 THEN 1 ELSE 0 END),0) AS invalid_rows FROM bill_document_storage_usage"
});
const safeNonnegative=(value)=>{
  if (typeof value==="string" && /^\d+$/.test(value)) value=Number(value);
  return typeof value==="number" && Number.isSafeInteger(value) && value>=0 ? value : null;
};
const normalize=(record,keys)=>{
  if (!record || typeof record!=="object") throw Error("aggregate_unavailable");
  const result={};
  for(const key of keys){
    const n=safeNonnegative(record[key]);
    if(n===null) throw Error("invalid_aggregate");
    result[key]=n;
  }
  return result;
};
export async function inspectMigrationSafety(db,history){
  const scope="read_only_aggregates_without_customer_identifiers";
  const initial={
    scope,
    release_authorized:false,
    backup_verified:false,
    bill_sha256_bytes_independently_verified:false,
    restore_bookmark_verified:false
  };
  if(history?.state!=="migrations_pending" ||
     history?.history?.applied_count!==16 ||
     history?.history?.latest!=="0016_assessment_reports.sql")
    return {...initial,state:"history_not_eligible",data:null,anomalies:["migration_history_not_at_expected_baseline"]};
  try{
    const [metaResult,columnsResult]=await Promise.all([
      db.prepare(METADATA).all(),
      db.prepare(OPPORTUNITY_COLUMNS).all()
    ]);
    if (!Array.isArray(metaResult?.results)||!Array.isArray(columnsResult?.results))
      throw Error("metadata_missing");
    const objects=new Set(metaResult.results.map(row=>row?.name).filter(x=>typeof x==="string"));
    const opportunitiesColumns=new Set(columnsResult.results.map(row=>row?.name).filter(x=>typeof x==="string"));
    const data={};
    const keys={
      people:["total"],
      properties:["total","orphan_people"],
      opportunities:["total","orphan_people","orphan_properties"],
      bills:["total","declared_bytes","stored_bytes","mismatched_sizes","unsupported_types","invalid_sizes","invalid_sha_lengths","orphan_enquiries"],
      storage:["rows","recorded_bytes","invalid_rows"]
    };
    for(const [name,sql] of Object.entries(AGGREGATES)){
      data[name]=normalize(await db.prepare(sql).first(),keys[name]);
    }
    const partialObjects=[
      "customers","customer_contacts","customer_properties","customer_relationship_events","bill_documents_v2"
    ].filter(x=>objects.has(x));
    const missingBillTriggers=[
      "bill_documents_capacity_before_insert",
      "bill_documents_usage_after_insert",
      "bill_documents_usage_after_delete"
    ].filter(x=>!objects.has(x));
    const anomalies=[];
    if(partialObjects.length)anomalies.push("unexpected_partial_migration_objects");
    if(opportunitiesColumns.has("customer_id"))anomalies.push("unexpected_customer_id_column");
    if(missingBillTriggers.length)anomalies.push("missing_original_bill_triggers");
    if(data.properties.orphan_people!==0)anomalies.push("orphan_properties");
    if(data.opportunities.orphan_people!==0)anomalies.push("orphan_opportunity_people");
    if(data.opportunities.orphan_properties!==0)anomalies.push("orphan_opportunity_properties");
    if(data.bills.mismatched_sizes!==0 || data.bills.declared_bytes!==data.bills.stored_bytes)
      anomalies.push("bill_file_byte_count_mismatch");
    if(data.bills.unsupported_types!==0||data.bills.invalid_sizes!==0||data.bills.invalid_sha_lengths!==0)
      anomalies.push("bill_document_metadata_invalid");
    if(data.bills.orphan_enquiries!==0)anomalies.push("orphan_bill_enquiries");
    if(data.storage.rows!==1 || data.storage.invalid_rows!==0 ||
      data.storage.recorded_bytes!==data.bills.declared_bytes)
      anomalies.push("bill_usage_counter_mismatch");
    return {
      ...initial,
      state:anomalies.length?"manual_reconciliation_required":"aggregate_checks_clear_backup_required",
      data,
      anomalies,
      partial_objects:partialObjects,
      missing_bill_triggers:missingBillTriggers,
      expected_customer_backfill_rows:data.people.total,
      expected_property_links:data.properties.total,
      expected_opportunity_links:data.opportunities.total,
      note:"Counts and byte lengths do not verify SHA-256 digests or create a recoverable backup. No migration was run."
    };
  }catch{
    return {...initial,state:"aggregate_check_unavailable",data:null,anomalies:["read_only_query_failed"]};
  }
}
