// Owner-authorised, evidence-limited research recovery.
// Never generates or releases marketing emails, changes consent or creates campaigns.
const GUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const PRIORITY="archive-priority:v1:",SOURCE="archive-contact-source:v1:",TRIAGE="archive-triage:v1:";
const count=n=>Number.isSafeInteger(Number(n))&&Number(n)>=0?Number(n):0;
const clean=s=>String(s||"").trim();
const safeUrl=s=>{try{const u=new URL(s);return u.protocol==="https:"&&!u.username&&!u.password&&u.hostname.includes(".")?u:null}catch{return null}};
function officialSameHost(a,b){
 const aa=safeUrl(a),bb=safeUrl(b);if(!aa||!bb)return false;
 const h=s=>s.hostname.toLowerCase().replace(/^www\./,"");
 const x=h(aa),y=h(bb);
 return x===y||x.endsWith("."+y)||y.endsWith("."+x);
}
// These are candidate-priority hints based solely on the saved research text,
// never estimated electricity consumption, purchasing intent or permission.
const positive=[
 [/\bcnc\b|\bmazak\b|lathes?|machin(?:es|ing)|laser cutting|metal fabrication|welding|foundry|smelt|kilns?/i,30,"documented industrial plant or machining"],
 [/refrigerat|freezer|cold.?stor|chiller|cool.?room|cold chain|ice making/i,30,"documented refrigeration or cold storage"],
 [/bak(?:ing|ery)|bread.?production|commercial ovens?|biscuit.?manufactur|food.?processing/i,26,"documented bakery or food-production operation"],
 [/compressor|production line|injection mould|extrud|kiln|dryer|press machine|industrial furnace|autoclave|motors?/i,25,"equipment with potential electricity demand"],
 [/irrigat|dairy|pumping|grain.?mill|abattoir|poultry farm|feedlot/i,22,"documented agricultural or processing operation"],
 [/laundr|hotel|restaurant|hospitality|commercial kitchen|brewery/i,18,"documented hospitality or laundry operation"],
 [/sporting facilit|clubhouse|sports field|tennis courts|lighting upgrades|community sport/i,13,"sporting or community facilities"],
 [/solar|battery|inverter|electricity|energy bills|energy efficiency|electrificat/i,10,"energy-related fact recorded"]
];
const negative=[
 [/no (?:installation|commissioning) proof|proposal (?:only|unconfirmed)|historic(?:al)? project|past grant|proposed installation/i,12,"historical or proposed project not proof of installation"],
 [/not PV purchasing intent|not solar purchasing intent|not energy decision-maker|media marketing|supplier rather than end customer/i,25,"weak purchasing relevance recorded"],
 [/unverified|unknown legal operator|conflicting|not verified|unclear operator/i,10,"existing uncertainty recorded"]
];
export function energyDiscoveryPriority(p){
 const facts=clean(p.verified_facts);let score=10,reasons=[];
 for(const [re,value,reason] of positive)if(re.test(facts)){score+=value;reasons.push(reason)}
 if(/factory|production|manufactur|industrial site|onsite|on.site|operations|plant|facility|business premises|physical site|workshop|commercial property|site at|address|street|road|drive|court/i.test(facts)){
  score+=9;reasons.push("physical operational site mentioned");
 }
 if(safeUrl(p.source_url))score+=7;
 if(p.state)score+=4;
 if(p.sector==="industrial")score+=7;
 if(p.sector==="club")score+=3;
 for(const [re,penalty,why] of negative)if(re.test(facts)){score-=penalty;reasons.push("Caution: "+why)}
 if(/anybusiness\.com\.au|businessesforsale|truelocal|yellowpages|startlocal/i.test(p.source_url||"")){
  score-=25;reasons.push("Caution: third-party listing; operator identity needs review")
 }
 score=Math.max(0,Math.min(100,score));
 return {score,tier:score>=65?"high":score>=40?"medium":"lower",
  reasons:[...new Set(reasons)].slice(0,8),
  role_not_found:true,site_energy_usage_not_measured:true,
  original_facts_only:true,contact_permission_not_checked:true,
  recommended_action:"Find an appropriate business contact from the retained source, then review the lawful basis separately."};
}
export async function prioritizeDiscoveryBatch(db,after=""){
 if(after&&(!/^[a-z0-9][a-z0-9._:-]{0,127}$/i.test(after)))return {ok:false,error:"Invalid priority cursor",status:400};
 const q=await db.prepare(
  "SELECT p.* FROM acquisition_prospects p JOIN acquisition_events t ON t.idempotency_key=?||p.id "+
  "WHERE p.campaign_id IS NULL AND p.id>? AND p.contact_basis='none' "+
  "AND json_valid(t.details_json)=1 AND json_extract(t.details_json,'$.stage')='business_contact_discovery' "+
  "ORDER BY p.id LIMIT 50"
 ).bind(TRIAGE,after).all();
 if(!q.success)return {ok:false,error:"Saved research queue unavailable",status:503};
 const rows=q.results||[],next=rows.length===50?rows[rows.length-1].id:null;
 if(!rows.length)return {ok:true,processed:0,added:0,already_done:0,next_cursor:null,done:true,
  ...await discoveryPrioritySummary(db),emails_sent:0};
 const statements=rows.map(p=>{
  const score=energyDiscoveryPriority(p);
  return db.prepare("INSERT OR IGNORE INTO acquisition_events "+
   "(id,prospect_id,campaign_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) "+
   "SELECT ?,p.id,NULL,'research_logged',?,?,?,'system:research_recovery_priority','owner_reported' "+
   "FROM acquisition_prospects p WHERE p.id=? AND p.campaign_id IS NULL AND p.contact_basis='none' "+
   "AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=p.id)")
   .bind(crypto.randomUUID(),p.source_url,JSON.stringify({
    kind:"original_research_energy_priority_v1",...score,
    source_checked_at:p.source_checked_at,source_record_key:p.idempotency_key,
    research_rechecked:false,marketing_consent_granted:false,
    created_at:new Date().toISOString()
   }),PRIORITY+p.id,p.id)
 });
 const outcomes=await db.batch(statements);
 if(outcomes.length!==rows.length||outcomes.some(x=>x?.success===false))
  return {ok:false,error:"Priority audit write incomplete",status:503};
 const added=outcomes.reduce((n,x)=>n+count(x.meta?.changes),0);
 return {ok:true,processed:rows.length,added,already_done:rows.length-added,
  next_cursor:next,done:!next,emails_sent:0,...await discoveryPrioritySummary(db)};
}
export async function discoveryPrioritySummary(db,tier=null,limit=12){
 if(tier!==null&&!["high","medium","lower"].includes(tier))
  return {ok:false,error:"Invalid priority filter",status:400};
 const [groups,remaining]=await Promise.all([
  db.prepare("SELECT json_extract(e.details_json,'$.tier') AS tier,COUNT(*) AS n,"+
   "SUM(CASE WHEN p.contact_suppressed=0 AND p.contact_basis='none' "+
   "AND (p.contact_email IS NULL OR trim(p.contact_email)='') THEN 1 ELSE 0 END) AS pending,"+
   "SUM(CASE WHEN p.contact_email IS NOT NULL AND trim(p.contact_email)<>'' THEN 1 ELSE 0 END) AS contact_recorded "+
   "FROM acquisition_events e JOIN acquisition_prospects p ON p.id=e.prospect_id "+
   "WHERE e.idempotency_key LIKE 'archive-priority:v1:%' AND p.campaign_id IS NULL "+
   "GROUP BY tier").all(),
  db.prepare("SELECT COUNT(*) AS n FROM acquisition_prospects p JOIN acquisition_events t "+
   "ON t.idempotency_key='archive-triage:v1:'||p.id "+
   "WHERE p.campaign_id IS NULL AND json_valid(t.details_json)=1 "+
   "AND json_extract(t.details_json,'$.stage')='business_contact_discovery' "+
   "AND NOT EXISTS(SELECT 1 FROM acquisition_events e WHERE e.idempotency_key='archive-priority:v1:'||p.id)").first()
 ]);
 if(!groups.success)return {ok:false,error:"Saved priority counts unavailable",status:503};
 const tiers=Object.fromEntries((groups.results||[]).map(x=>[x.tier,count(x.n)]));
 const pendingByTier=Object.fromEntries((groups.results||[]).map(x=>[x.tier,count(x.pending)]));
 const recordedByTier=Object.fromEntries((groups.results||[]).map(x=>[x.tier,count(x.contact_recorded)]));
 const items=await db.prepare("SELECT p.id,p.organization_name,p.sector,p.state,p.source_url,"+
  "json_extract(e.details_json,'$.score') AS score,"+
  "json_extract(e.details_json,'$.tier') AS tier,"+
  "json_extract(e.details_json,'$.reasons') AS reasons_json "+
  "FROM acquisition_events e JOIN acquisition_prospects p ON p.id=e.prospect_id "+
  "WHERE e.idempotency_key LIKE 'archive-priority:v1:%' AND p.campaign_id IS NULL "+
  "AND p.contact_suppressed=0 AND p.contact_basis='none' "+
  "AND (p.contact_email IS NULL OR trim(p.contact_email)='') "+
  "AND (? IS NULL OR json_extract(e.details_json,'$.tier')=?) "+
  "ORDER BY CAST(json_extract(e.details_json,'$.score') AS INTEGER) DESC,p.id LIMIT ?")
  .bind(tier,tier,Math.min(40,Math.max(1,count(limit)))).all();
 return {priority_totals:tiers,prioritized:Object.values(tiers).reduce((a,b)=>a+b,0),
  priority_pending_by_tier:pendingByTier,
  actionable_contact_discovery_remaining:Object.values(pendingByTier).reduce((a,b)=>a+b,0),
  contacts_already_recorded_by_tier:recordedByTier,
  previously_missing_contacts_now_recorded:Object.values(recordedByTier).reduce((a,b)=>a+b,0),
  priority_remaining:count(remaining?.n),
  priority_records:(items.results||[]).map(x=>({...x,reasons:JSON.parse(x.reasons_json||"[]"),reasons_json:undefined})),
  priorities_are_research_only:true,no_customer_emails_sent:true};
}
const allowedOutcomes=new Set(["published_email_found","source_unavailable","address_not_found","source_restriction_observed"]);
function normalizeResult(s){
 if(s==="published_email_found")return s;
 if(s==="published_email_not_found_on_checked_pages")return "address_not_found";
 if(s==="source_contains_solicitation_warning")return "source_restriction_observed";
 return "source_unavailable";
}
function knownOfficeRole(s){
 return /^(sales|general enquiries|administration|president|general manager|gm|ceo)$/i.test(clean(s));
}
function unsuitablePage(page){
 return /(?:privacy|policy|faqs|accessibility|directory|terms|download|marketing-preferences)/i.test(new URL(page).pathname);
}
export async function storeExistingEmailSourceBatch(db,records){
 if(!Array.isArray(records)||records.length<1||records.length>20)
  return {ok:false,error:"Supply 1–20 original address-source checks",status:400};
 const seen=new Set(),decisions=[];let auditAdded=0,sourceCompleted=0;
 for(const row of records){
  const id=clean(row.prospect_id),email=clean(row.email).toLowerCase();
  if(!GUID.test(id)||seen.has(id)||!MAIL.test(email)||clean(row.outcome).length>90||
    clean(row.excerpt).length>320||clean(row.page).length>700||
    !/^\d{4}-\d{2}-\d{2}$/.test(clean(row.checked_on)))
   return {ok:false,error:"Invalid or duplicated research row",status:400};
  seen.add(id);
 }
 for(const row of records){
  const id=clean(row.prospect_id),email=clean(row.email).toLowerCase();
  const p=await db.prepare(
   "SELECT p.*,t.details_json AS original_triage FROM acquisition_prospects p "+
   "JOIN acquisition_events t ON t.idempotency_key=?||p.id "+
   "WHERE p.id=? AND p.campaign_id IS NULL AND p.contact_basis='none' LIMIT 1"
  ).bind(TRIAGE,id).first();
  if(!p||Number(p.contact_suppressed)===1||p.status==="disqualified"||
    email!==clean(p.contact_email).toLowerCase()||
    JSON.parse(p.original_triage||"{}").stage!=="contact_source_and_permission_review"){
   decisions.push({id,status:"existing_record_not_eligible"});continue;
  }
  const outcome=normalizeResult(clean(row.outcome));
  const page=clean(row.page),excerpt=clean(row.excerpt);
  const hasExact=outcome==="published_email_found"&&
    excerpt.toLowerCase().includes(email)&&officialSameHost(page,p.source_url);
  const contextSafe=hasExact&&!unsuitablePage(page)&&knownOfficeRole(p.contact_role)&&
   !/not verified|hypothesis|external directory/i.test(String(p.contact_role||""));
  const sourceShouldSave=contextSafe&&!clean(p.contact_address_source_url);
  let modified=0;
  if(sourceShouldSave){
   const prior=clean(p.contact_evidence);
   const detail=("RESEARCH ONLY — NOT CONSENT. The saved email was observed on a public page "+
    page+" during source check "+row.checked_on+
    ". The existing role is "+p.contact_role+
    ". Marketing permission and work relevance still require separate review.").slice(0,400);
   const value=(prior?prior.slice(0,110)+". ":"")+detail;
   const result=await db.prepare(
    "UPDATE acquisition_prospects SET contact_address_source_url=?,contact_evidence=?,updated_at=CURRENT_TIMESTAMP "+
    "WHERE id=? AND lower(contact_email)=? AND campaign_id IS NULL AND contact_basis='none' "+
    "AND contact_suppressed=0 AND status IN ('needs_permission','researched') "+
    "AND (contact_address_source_url IS NULL OR trim(contact_address_source_url)='') "+
    "AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id)"
   ).bind(page,value,id,email).run();
   modified=count(result?.meta?.changes);
   if(modified===1)sourceCompleted++;
  }
  const details={kind:"saved_email_public_source_check_v1",outcome,original_outcome:clean(row.outcome).slice(0,90),
   checked_on:clean(row.checked_on),page:hasExact?page:null,
   exact_saved_address_observed:hasExact,
   source_record_key:p.idempotency_key,
   excerpt:hasExact?excerpt.slice(0,250):null,
   contact_source_recorded:modified===1,
   source_context_role_still_needs_review:true,
   address_evidence_not_marketing_consent:true,marketing_permission_granted:false,
   campaign_assignment_changed:false,external_email_sent:false};
  const insert=await db.prepare(
   "INSERT OR IGNORE INTO acquisition_events "+
   "(id,prospect_id,campaign_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) "+
   "VALUES (?,?,NULL,'research_logged',?,?,?,'system:original_email_source_review','owner_reported')"
  ).bind(crypto.randomUUID(),id,p.source_url,JSON.stringify(details),SOURCE+id).run();
  auditAdded+=count(insert?.meta?.changes);
  decisions.push({id,status:hasExact?(modified===1?"source_evidence_recorded":"source_match_held_for_role_or_context"):"source_not_confirmed",
   outcome,record_updated:modified===1});
 }
 return {ok:true,received:records.length,decisions,
  new_audits:auditAdded,source_evidence_completed:sourceCompleted,
  permission_approvals_created:0,drafts_created:0,customer_emails_sent:0};
}
export async function emailSourceSummary(db){
 const result=await db.prepare(
  "SELECT json_extract(e.details_json,'$.outcome') AS outcome,COUNT(*) AS n,"+
  "SUM(CASE WHEN json_extract(e.details_json,'$.exact_saved_address_observed')=1 THEN 1 ELSE 0 END) AS matched,"+
  "SUM(CASE WHEN json_extract(e.details_json,'$.contact_source_recorded')=1 THEN 1 ELSE 0 END) AS recorded "+
  "FROM acquisition_events e JOIN acquisition_prospects p ON p.id=e.prospect_id "+
  "WHERE e.idempotency_key LIKE 'archive-contact-source:v1:%' AND p.campaign_id IS NULL GROUP BY outcome"
 ).all();
 if(!result.success)return {ok:false,error:"Contact source audit readback unavailable",status:503};
 const categories=(result.results||[]).map(x=>({outcome:x.outcome,count:count(x.n),
  matched:count(x.matched),source_saved:count(x.recorded)}));
 return {source_reviews:categories.reduce((n,x)=>n+x.count,0),
  source_matches:categories.reduce((n,x)=>n+x.matched,0),
  source_evidence_saved:categories.reduce((n,x)=>n+x.source_saved,0),
  by_outcome:categories,marketing_permissions_changed:0,
  no_email_sends:true};
}