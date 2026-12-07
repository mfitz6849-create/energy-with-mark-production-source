// Owner-authorised deterministic triage of already-saved Production research.
// Saves a reversible audit/work queue ONLY; never changes original contact
// evidence, campaign membership, contact basis, customer email or send status.
const VERSION="archive-triage:v1:";
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm=s=>String(s||"").toLowerCase().normalize("NFKD")
 .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
const safeInt=v=>Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):0;
function target(p){
 if(p.sector==="club"||/\b(football|hockey|netball|sporting|surf life saving|golf club|cricket club)\b/i.test(String(p.organization_name||"")))
  return "sport_facilities_research";
 if(p.sector==="partner")return "partner_relationship_research";
 return "general_commercial_research";
}
export function classifySavedProspect(p,allNames,now=new Date()){
 const name=norm(p.organization_name);
 const exactNameMatches=allNames.get(name)||[];
 const identityReview=name.length>3&&exactNameMatches.some(x=>x!==p.id);
 const address=String(p.contact_email||"").trim();
 const hasEmail=EMAIL.test(address);
 const source=String(p.source_url||"");
 let sourceHasValidUrl=false;
 try{const u=new URL(source);sourceHasValidUrl=u.protocol==="https:"&&!u.username&&!u.password&&Boolean(u.hostname.includes("."))}catch{}
 const rawDate=String(p.source_checked_at||"").slice(0,10);
 const at=/^\d{4}-\d{2}-\d{2}$/.test(rawDate)?Date.parse(rawDate+"T00:00:00Z"):NaN;
 const age=Number.isFinite(at)?Math.floor((now.valueOf()-at)/86400000):null;
 const needsSourceReview=!sourceHasValidUrl||age===null||age<0||age>90;
 const blocked=Number(p.contact_suppressed)===1||p.status==="disqualified";
 // Category priority matters: don't advance duplicates or restricted prospects.
 const stage=blocked?"existing_restriction":
  identityReview?"identity_review":
  needsSourceReview?"source_evidence_refresh":
  hasEmail?"contact_source_and_permission_review":"business_contact_discovery";
 const sourceContactPresent=!!String(p.contact_address_source_url||"").trim()
  &&!!String(p.contact_evidence||"").trim()
  &&!!String(p.contact_role||"").trim();
 const statement=String(p.verified_facts||"");
 const lowFitSignal=/\bnot\s+(?:pv\s+)?purchas(?:ing|e)\s+intent\b|\bno\s+installation\s+(?:or\s+)?(?:commissioning\s+)?proof\b|\bhistorical\s+(?:proposed|proposal|project)\b/i.test(statement);
 const energyOperationSignal=/\b(compressor|kiln|laser|weld|cnc|bakery|baking|freezer|refrigerat|cold stor|moulding|machin|laundry|oven|dairy|irrigation)\b/i.test(statement);
 return {
  stage,track:target(p),next_action:stage==="identity_review"?"compare_existing_organisation_and_do_not_duplicate":
   stage==="existing_restriction"?"preserve_contact_restriction":
   stage==="source_evidence_refresh"?"review_original_source_before_contact_enrichment":
   stage==="contact_source_and_permission_review"?"confirm_saved_contact_source_and_legal_basis":
   "identify_role_appropriate_business_contact_from_original_source",
  source_record_id:String(p.idempotency_key||""),
  checked_on:rawDate||null,source_age_days:age,
  contact_email_present:hasEmail,contact_basis_recorded:p.contact_basis!=="none",
  complete_contact_source_evidence:sourceContactPresent,
  identity_name_match:identityReview,
  historical_or_uncertain_fact_flag:lowFitSignal,
  energy_operations_in_saved_facts_flag:energyOperationSignal,
  original_source_preserved:true,research_rechecked:false,
  independent_legal_clearance:false,marketing_permission_granted:false,
  customer_email_sent:false,send_ready:false,
  classifier_version:"archive-triage-v1"
 };
}
export async function classifyArchiveBatch(db,cursor="",now=new Date()){
 if(cursor&&!UUID.test(cursor))return {ok:false,error:"Invalid next-record cursor",status:400};
 const result=await db.prepare(
  "SELECT * FROM acquisition_prospects WHERE campaign_id IS NULL AND id>? ORDER BY id ASC LIMIT 50"
 ).bind(cursor).all();
 if(!result.success)return {ok:false,error:"Could not read unassigned research",status:503};
 const records=result.results||[];
 const next=records.length===50?String(records[records.length-1].id):null;
 if(!records.length)return {...await readArchiveSummary(db),processed:0,new_classifications:0,
  already_classified:0,next_cursor:null,done:true,emails_sent:0};
 const all=await db.prepare("SELECT id,organization_name FROM acquisition_prospects").all();
 if(!all.success)return {ok:false,error:"Organisation identity records unavailable",status:503};
 const byName=new Map();
 for(const p of all.results||[]){
  const k=norm(p.organization_name);
  if(!k)continue;
  if(!byName.has(k))byName.set(k,[]);
  byName.get(k).push(p.id);
 }
 const stmts=[];
 const planned={};
 for(const p of records){
  const c=classifySavedProspect(p,byName,now);
  planned[c.stage]=(planned[c.stage]||0)+1;
  stmts.push(db.prepare(
   "INSERT OR IGNORE INTO acquisition_events (id,prospect_id,campaign_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) "+
   "SELECT ?,p.id,NULL,'research_logged',?,?,?,'system:owner_archive_triage','owner_reported' "+
   "FROM acquisition_prospects p WHERE p.id=? AND p.campaign_id IS NULL AND p.contact_basis='none' "+
   "AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=p.id)"
  ).bind(crypto.randomUUID(),String(p.source_url||""),JSON.stringify({
   kind:"original_research_triage_v1",...c
  }),VERSION+p.id,p.id));
 }
 const writes=await db.batch(stmts);
 if(writes.length!==records.length||writes.some(x=>x?.success===false))
  return {ok:false,error:"Triage write result incomplete; readback required",status:503,
   processed:records.length,next_cursor:next};
 const added=writes.reduce((n,x)=>n+safeInt(x.meta?.changes),0);
 return {...await readArchiveSummary(db),processed:records.length,
  new_classifications:added,already_classified:records.length-added,
  batch_stage_counts:planned,next_cursor:next,done:!next,emails_sent:0,
  campaign_memberships_changed:0,contact_basis_changed:0,original_evidence_changed:0};
}
export async function readArchiveSummary(db,stage=null,limit=25){
 if(stage!==null&&![
  "existing_restriction","identity_review","source_evidence_refresh",
  "contact_source_and_permission_review","business_contact_discovery"
 ].includes(stage))return {ok:false,error:"Unsupported classification",status:400};
 const [groups,remaining,count]=await Promise.all([
  db.prepare(
   "SELECT json_extract(e.details_json,'$.stage') AS stage,"+
   "json_extract(e.details_json,'$.track') AS track,COUNT(*) AS n "+
   "FROM acquisition_events e JOIN acquisition_prospects p ON p.id=e.prospect_id "+
   "WHERE e.idempotency_key LIKE 'archive-triage:v1:%' "+
   "AND json_valid(e.details_json)=1 AND p.campaign_id IS NULL "+
   "GROUP BY stage,track ORDER BY n DESC"
  ).all(),
  db.prepare("SELECT COUNT(*) AS n FROM acquisition_prospects p WHERE p.campaign_id IS NULL AND NOT EXISTS(SELECT 1 FROM acquisition_events e WHERE e.idempotency_key='archive-triage:v1:'||p.id)").first(),
  db.prepare("SELECT COUNT(*) AS n FROM acquisition_prospects WHERE campaign_id IS NULL").first()
 ]);
 if(!groups.success)return {ok:false,error:"Classification readback unavailable",status:503};
 const categorized=(groups.results||[]).map(x=>({stage:x.stage,track:x.track,count:safeInt(x.n)}));
 const stages={};for(const x of categorized)stages[x.stage]=(stages[x.stage]||0)+x.count;
 let items=[];
 if(stage){
  const listing=await db.prepare(
   "SELECT p.id,p.organization_name,p.sector,p.state,p.contact_email,p.contact_role,"+
   "p.source_url,p.source_checked_at,p.created_by,"+
   "json_extract(e.details_json,'$.next_action') AS next_action,"+
   "json_extract(e.details_json,'$.track') AS research_track,"+
   "json_extract(e.details_json,'$.complete_contact_source_evidence') AS source_detail_complete "+
   "FROM acquisition_events e JOIN acquisition_prospects p ON p.id=e.prospect_id "+
   "WHERE e.idempotency_key LIKE 'archive-triage:v1:%' AND p.campaign_id IS NULL "+
   "AND json_valid(e.details_json)=1 AND json_extract(e.details_json,'$.stage')=? "+
   "ORDER BY p.source_checked_at DESC,p.id LIMIT ?"
  ).bind(stage,Math.min(50,Math.max(1,safeInt(limit)))).all();
  if(!listing.success)return {ok:false,error:"Classified queue unavailable",status:503};
  items=listing.results||[];
 }
 return {ok:true,classified:categorized.reduce((n,x)=>n+x.count,0),
  unassigned_total:safeInt(count?.n),not_yet_classified:safeInt(remaining?.n),
  by_stage:stages,by_track_and_stage:categorized,items,
  evidence_preserved:true,contact_permissions_not_inferred:true,
  campaigns_unchanged:true,send_ready_created:0,
  note:"Research tasks are queued from saved evidence. Classification does not update source facts, classify legal consent, create drafts or send mail."};
}
