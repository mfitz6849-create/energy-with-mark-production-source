import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";

// Local-only inventory verification. No API writes or SQL execution.
// Pins deployed source 92af090 and observed ordered ledger through 0037.
// Recognising existing SQL does not extend execution authorisation.
export const PRODUCTION_NAME="ewm-business-crm";
export const PRODUCTION_ID="ea90fda8-560e-470b-bda5-97aabb56af51";
export const PREVIEW_ID="8ba3fbec-45bf-4944-be51-ad9df301dd1d";
export const APPROVED_FILES=Object.freeze([
  {
    "name": "0001_initial.sql",
    "blob": "39555fdef8adce462225099fa69e458609700468"
  },
  {
    "name": "0002_anonymous_calculator_events.sql",
    "blob": "39c74405e1e52b29a6e28f7c253b3c6be24a2a48"
  },
  {
    "name": "0003_detailed_calculator_events.sql",
    "blob": "a2c9d463e5265e48fa70d4f01748eee3adbff1f6"
  },
  {
    "name": "0004_calculator_quality_events.sql",
    "blob": "2c4c4d877f31cf4660072ad40dacc7018ff462b6"
  },
  {
    "name": "0005_contact_and_marketing_preferences.sql",
    "blob": "966a74f4579d3a59a25831c44ea7ec89ef1bda4f"
  },
  {
    "name": "0006_customer_progress.sql",
    "blob": "0c2eab906846707c7242fbf019d2fba2ab44012f"
  },
  {
    "name": "0007_bill_documents.sql",
    "blob": "fd306d1a4449f3def08f81f16f91e8af8b532c85"
  },
  {
    "name": "0008_lark_mail_connection.sql",
    "blob": "1751709d2ae5ebf620dfea1d5cb9afbff427b3a5"
  },
  {
    "name": "0009_properties.sql",
    "blob": "06994e6c430d08183b9e146482faa5d3f88c357f"
  },
  {
    "name": "0010_enquiry_calculator_snapshot.sql",
    "blob": "dec508c753b8992816ead0d09577e608387c1403"
  },
  {
    "name": "0011_lark_mail_messages.sql",
    "blob": "eb5df6e3179973c3ff3680f0a8c029a99928fa4d"
  },
  {
    "name": "0012_opportunity_properties.sql",
    "blob": "69f67bf24c001022d0460049ad5928ebcdb0e3ac"
  },
  {
    "name": "0013_legacy_business_records.sql",
    "blob": "3eafd49fbe13b8636f7c0299e9349c15ba0951e4"
  },
  {
    "name": "0014_lark_mail_folder_sync_state.sql",
    "blob": "05ab7c93bb7dffbf828c7cfa82440b2265a37ac4"
  },
  {
    "name": "0015_proposal_delivery.sql",
    "blob": "e0b14507d367ee066ac8af9d6f64afa777853d16"
  },
  {
    "name": "0016_assessment_reports.sql",
    "blob": "a29e75e528ad95cbbaf190b6b04745a7389e9895"
  },
  {
    "name": "0017_acquisition_pipeline.sql",
    "blob": "f3a8a0ace058f09f01ddc57d212abe88c1738f9d"
  },
  {
    "name": "0018_acquisition_evidence_controls.sql",
    "blob": "87133a098a6926f9f86293bbc11d42f9460aef1c"
  },
  {
    "name": "0019_acquisition_outreach_deliveries.sql",
    "blob": "495e454da14ae0b29fa4b98c71aa53a648b23854"
  },
  {
    "name": "0020_acquisition_reengagement_followups.sql",
    "blob": "f8d2345566982f2100687399c06006d0d239ebbc"
  },
  {
    "name": "0021_social_content_batches.sql",
    "blob": "136bf67055f8f41f55379a297dd8f0d74367c771"
  },
  {
    "name": "0022_anonymous_analytics_aggregate.sql",
    "blob": "c13e61ee44908235d2f11e6665d3314f80a71150"
  },
  {
    "name": "0023_social_content_workspace.sql",
    "blob": "e0162a8ce87f077cbce306400452e58bca47bcc8"
  },
  {
    "name": "0024_customer_relationships.sql",
    "blob": "58df5bee7153095d899b78dcf61ae6ef7fd48b8e"
  },
  {
    "name": "0025_bill_document_heic.sql",
    "blob": "661fde82481256bb34f7975c8f1f24e4023a16dc"
  },
  {
    "name": "0026_owner_unavailability_blocks.sql",
    "blob": "1410181a5cf5bd530f60f769e08972a6e0707e45"
  },
  {"name":"0027_lark_mail_review_decisions.sql","blob":"2941f8891b12a02cc740125f202d352e75d2b05e"},
  {"name":"0028_acquisition_sector_summary_indexes.sql","blob":"b2b81859886954b17318927f701254706819fbf4"},
  {"name":"0029_acquisition_inbox_reply_indexes.sql","blob":"eb18954b8aec654545ab4c5c656e5ceac71922f8"},
  {"name":"0030_campaign_approval_queue_indexes.sql","blob":"87a42bacaa8935892303ad74ae47fc19b5a7998d"},
  {"name":"0031_campaign_approval_limits.sql","blob":"3a3d94b6fdb516869596fae46d0a51973c79893f"},
  {"name":"0032_owner_business_research_intake.sql","blob":"792476141f60526b6604c5dcf64c833bf4a148d6"},
  {"name":"0033_mailbox_triage_owner_mail.sql","blob":"1d9da392299b32711705e862b81c32d4a6b09bd7"},
  {"name":"0034_customer_proposal_presentation.sql","blob":"2930247abec876099ded9f6ae129789bab1c2683"},
  {"name":"0035_acquisition_engagement_tracking.sql","blob":"0253c23f5b96690e8fe56ad1ee903edcd4fdaab1"},
  {"name":"0036_social_native_schedule_receipts.sql","blob":"46bdc75864c0719070d47a884978d8c1d1a62017"},
  {"name":"0037_d1_daily_row_read_hotpath_indexes.sql","blob":"9fa21963fac29a2232b9bf935d3d4574917e1c98"}
]);
export const gitBlobHash=buffer=>createHash("sha1").update("blob "+buffer.length+"\0").update(buffer).digest("hex");
export function verifyProductionMigrationInventory(config,names,hashes){
  if(!Array.isArray(config?.d1_databases)||config.d1_databases.length!==1)
    throw Error("Safe stop: exactly one D1 binding required");
  const db=config.d1_databases[0];
  if(db.binding!=="DB"||db.database_name!==PRODUCTION_NAME||db.database_id!==PRODUCTION_ID||db.database_id===PREVIEW_ID)
    throw Error("Safe stop: Production database identity mismatch");
  if(!Array.isArray(names)||names.length!==APPROVED_FILES.length||
    names.some((name,i)=>name!==APPROVED_FILES[i].name))
    throw Error("Safe stop: SQL filename, count or order changed");
  if(!hashes||typeof hashes!=="object")throw Error("Safe stop: no file hashes");
  for(const {name,blob} of APPROVED_FILES)
    if(hashes[name]!==blob)throw Error("Safe stop: reviewed SQL content changed: "+name);
  return {database_name:PRODUCTION_NAME,database_id:PRODUCTION_ID,sql_files:APPROVED_FILES.length,
    recorded_baseline_expected:16,observed_history_expected:37,sql_execution_authorized:false,mutations_performed:false,remote_db_checked:false,
    recovery_verified:false};
}
export function validateProductionLocalFiles(){
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
  const configPath=path.join(root,"workers/energy-with-mark-follow-up/wrangler.production-migrations.jsonc");
  const config=JSON.parse(fs.readFileSync(configPath,"utf8"));
  if(config?.d1_databases?.[0]?.migrations_dir!=="../../migrations")
    throw Error("Safe stop: wrong SQL directory");
  const migrationPath=path.resolve(path.dirname(configPath),config.d1_databases[0].migrations_dir);
  if(migrationPath!==path.join(root,"migrations"))throw Error("Safe stop: SQL directory mismatch");
  const names=fs.readdirSync(migrationPath).filter(name=>name.endsWith(".sql")).sort();
  const hashes=Object.fromEntries(names.map(name=>[name,gitBlobHash(fs.readFileSync(path.join(migrationPath,name)))]));
  return verifyProductionMigrationInventory(config,names,hashes);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  console.log(JSON.stringify({...validateProductionLocalFiles(),scope:"LOCAL SQL ONLY — NEVER A PRODUCTION DB CONNECTION"},null,2));
}
