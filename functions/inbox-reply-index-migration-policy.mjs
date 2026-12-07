// Additive, index-only migration 0029; never authorises legacy data rewrites.
export const INBOX_REPLY_INDEX_MIGRATION="0029_acquisition_inbox_reply_indexes.sql";
export const INBOX_REPLY_INDEX_NAMES=Object.freeze([
 "acquisition_prospects_contact_email_lower_idx",
 "acquisition_outreach_sent_prospect_idx"
]);
const EXPECTED=Object.freeze({
 acquisition_prospects_contact_email_lower_idx:Object.freeze({
  table:"acquisition_prospects",
  sql:"CREATE INDEX IF NOT EXISTS acquisition_prospects_contact_email_lower_idx ON acquisition_prospects(lower(contact_email))"
 }),
 acquisition_outreach_sent_prospect_idx:Object.freeze({
  table:"acquisition_outreach_deliveries",
  sql:"CREATE INDEX IF NOT EXISTS acquisition_outreach_sent_prospect_idx ON acquisition_outreach_deliveries(prospect_id, sent_at) WHERE status='sent' AND sent_at IS NOT NULL"
 })
});
const normalized=value=>typeof value==="string"
 ? value.toLowerCase().replace(/\s+/g,"").replace(/ifnotexists/g,"").replace(/;$/g,"") : "";
export function isInboxReplyIndexMigration(state){
 return state?.ready===true&&state.applied===28&&state.next===INBOX_REPLY_INDEX_MIGRATION;
}
export function inspectInboxReplyIndexSchema(rows,requireBothIndexes=false){
 if(!Array.isArray(rows))return {ready:false,reason:"inbox_index_schema_unavailable"};
 const tables=new Set(rows.filter(row=>row?.type==="table").map(row=>row.name));
 for(const table of ["acquisition_prospects","acquisition_outreach_deliveries"])
  if(!tables.has(table))return {ready:false,reason:"inbox_index_required_tables_missing"};
 for(const name of INBOX_REPLY_INDEX_NAMES){
  const found=rows.filter(row=>row?.name===name);
  if(found.length>1)return {ready:false,reason:"inbox_index_name_conflict"};
  if(requireBothIndexes&&found.length!==1)return {ready:false,reason:"inbox_index_missing"};
  if(found.length===1){
   const row=found[0],expected=EXPECTED[name];
   if(row.type!=="index"||row.tbl_name!==expected.table||normalized(row.sql)!==normalized(expected.sql))
    return {ready:false,reason:"inbox_index_existing_definition_conflict"};
  }
 }
 return {ready:true,reason:null};
}
