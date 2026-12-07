// Owner-only, aggregate, READ-ONLY release observations.
// This cannot certify a real HTTP acceptance, proposal design or customer journey.
export const RELEASE_EVIDENCE_TABLES=Object.freeze([
  "enquiries","assessment_reports","activity_events","assessment_delivery_queue",
  "assessment_delivery_receipts","proposal_documents","lark_mail_messages"
]);
// These are created by the Worker only when the assessment delivery processor runs.
// Their joint absence is an observable pending state, not a failed SQL aggregate.
// A partially present pair is anomalous and must remain a release diagnostic failure.
const ON_DEMAND_DELIVERY_TABLES=Object.freeze([
  "assessment_delivery_queue","assessment_delivery_receipts"
]);
const SAFE_GROUPS=Object.freeze({
  assessment_reports:["owner_review","approved","rejected"],
  assessment_delivery_receipts:["accepted_by_lark","sent_confirmed"],
  assessment_delivery_queue:["queued","sending","accepted_by_lark","sent_confirmed","uncertain","held","cancelled"],
});
function safeCount(value){
  if(typeof value!=="number" && !(typeof value==="string" && /^[0-9]+$/.test(value)))return null;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}
export async function readOnlyReleaseCounts(db){
  const metadata=await db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('enquiries','assessment_reports','activity_events','assessment_delivery_queue','assessment_delivery_receipts','proposal_documents','lark_mail_messages')"
  ).all();
  const present=new Set((metadata.results??[]).map(row=>row.name));
  const deliveryTablesNotInitialized=ON_DEMAND_DELIVERY_TABLES.every(table=>!present.has(table));
  const tables={};
  let complete=true;
  // Constant SQL, no request-selected table name, no rows, no identifiers.
  for(const table of RELEASE_EVIDENCE_TABLES){
    if(!present.has(table)){
      const pending=deliveryTablesNotInitialized&&ON_DEMAND_DELIVERY_TABLES.includes(table);
      tables[table]={status:pending?"not_initialized":"missing",count:null};
      if(!pending)complete=false;
      continue;
    }
    try{
      const value=await db.prepare("SELECT COUNT(*) AS n FROM "+table).first();
      const n=safeCount(value?.n);
      tables[table]=n===null?{status:"unavailable",count:null}:{status:"observed",count:n};
      if(n===null)complete=false;
    }catch{tables[table]={status:"unavailable",count:null};complete=false;}
  }
  const statuses={};
  const status_aggregates={};
  for(const [table,expected] of Object.entries(SAFE_GROUPS)){
    if(tables[table]?.status!=="observed"){
      statuses[table]=null;
      status_aggregates[table]=tables[table]?.status==="not_initialized"?"not_initialized":"table_unavailable";
      if(tables[table]?.status!=="not_initialized")complete=false;
      continue;
    }
    try{
      const result=await db.prepare("SELECT status,COUNT(*) AS n FROM "+table+" GROUP BY status").all();
      const counts={};
      let unclassified=0;
      for(const row of result.results??[]){
        const n=safeCount(row.n);if(n===null)throw Error("Invalid status aggregate");
        if(typeof row.status==="string"&&expected.includes(row.status)){
          counts[row.status]=(counts[row.status]??0)+n;
        }else{unclassified+=n;}
      }
      if(unclassified)counts.other=unclassified;
      statuses[table]=counts;
      status_aggregates[table]="observed";
    }catch{
      statuses[table]=null;
      status_aggregates[table]="unavailable";
      complete=false;
    }
  }
  return {complete,tables,statuses,status_aggregates};
}
export function buildReleaseEvidenceStatus({
  hostname,previewDatabaseVerified,stage3cFlag,counts,checkedAt,
}){
  const isPreview=typeof hostname==="string"
    && hostname.toLowerCase().endsWith(".energy-with-mark-business.pages.dev");
  const previewIdentity=isPreview ? (previewDatabaseVerified===true?"verified":"not_verified") : "not_applicable";
  const writeFlag=stage3cFlag==="enabled"?"enabled":"disabled_or_unset";
  return {
    schema:"ewm-release-evidence-observation/v1",checked_at:checkedAt,
    environment:isPreview?"isolated_preview_host":"owner_canonical_host",
    preview_database_identity:previewIdentity,
    preview_stage3c_write_flag:writeFlag,
    preview_write_safe:isPreview&&previewDatabaseVerified===true&&writeFlag==="disabled_or_unset",
    counts,
    acceptance:{
      stage3c_http_201_and_409:"not_attested_by_read_only_diagnostics",
      stage3c_customer_row_preservation:"not_attested_by_read_only_diagnostics",
      stage4_opensolar_provider_draft:"not_attested_by_read_only_diagnostics",
      stage4_qualified_class_a_provider_review:"not_attested_by_read_only_diagnostics",
      stage4_lark_customer_delivery:"not_attested_by_read_only_diagnostics",
      github_actions_same_head:"requires_external_git_hub_verification",
    },
    cautions:[
      "Aggregate counts are not proof of an authenticated HTTP 201/409 or byte-for-byte D1 row preservation.",
      "Owner-attested lifecycle records are not provider API receipts, technical signoff or customer acceptance.",
      "This endpoint executes no writes and never unlocks Preview tests, sends mail, changes Production or fixes CI.",
    ],
  };
}
