import {RESEARCH_SEED,loadProtectedSeed} from "./private-research-seeds.mjs";
// Owner-supplied contact research is not marketing permission. This routine
// is idempotent and independent of Lark inbox/sender availability.
const marker="owner/research-seed/20261102/reconciled-v1.json";
export async function runOwnerResearchSeed(env){
 if(!env?.DB||!env?.EWM_MEDIA)return {status:"source_unavailable"};
 try{if(await env.EWM_MEDIA.head(marker))return {status:"fixed_source_already_reconciled",imported:0,marketing_sent:0};}catch{/* fail closed via verified source retrieval */}
 const source=await loadProtectedSeed(env.EWM_MEDIA,RESEARCH_SEED);
 if(!source)return {status:"source_unavailable",marketing_sent:0};
 return reconcileOwnerResearchSeed(env,source);
}
export async function reconcileOwnerResearchSeed(env,source){
 if(!env?.DB||source?.schema!=="ewm-owner-verified-research-seed-v1"||!Array.isArray(source.rows))return {status:"source_unavailable"};
 const db=env.DB;
  const existing=await db.prepare("SELECT lower(organization_name) AS org, lower(coalesce(contact_email,'')) AS email, lower(coalesce(website_url,'')) AS website, idempotency_key FROM acquisition_prospects").all();
  if (existing.success === false) return { status:"source_readback_failed" };
  const names=new Set(),emails=new Set(),keys=new Set();
  for(const p of existing.results||[]) {
    if(p.org)names.add(String(p.org).trim());
    if(p.email)emails.add(String(p.email).trim());
    if(p.idempotency_key)keys.add(String(p.idempotency_key));
  }
  let inSourceDuplicates=0,existingCount=0,skippedMalformed=0;
  const candidates=[];
  for(const row of source.rows){
    const org=String(row.organization_name||"").trim(),email=String(row.contact_email||"").trim().toLowerCase(),url=String(row.source_url||"").trim();
    if(!org||org.length>160||!/^https:\/\/[^ /\s]+\.[^ /\s]+/i.test(url)|| (email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) ||
      !["club","business"].includes(row.sector)) {skippedMalformed++;continue;}
    const key="owner-research:20261102:"+org.toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,100);
    if(names.has(org.toLowerCase())||keys.has(key)||(email&&emails.has(email))){existingCount++;continue;}
    if(candidates.some(x=>x.organization_name.toLowerCase()===org.toLowerCase()||(email&&x.contact_email===email))){inSourceDuplicates++;continue;}
    candidates.push({...row, contact_email:email, idempotency_key:key});
  }
  const batch=candidates.slice(0,20);
  if(!batch.length){
    // A fixed source is fully reconciled when no importable candidate remains.
    // Malformed source rows remain HELD and must not be silently imported,
    // but they must not trigger a full prospect-table scan every 15 minutes.
    if(env.EWM_MEDIA){
     try{await env.EWM_MEDIA.put(marker,JSON.stringify({
      schema:"ewm-fixed-research-reconciled-v1",source:"owner-research-initial-2026-11-02",
      completed_at:new Date().toISOString(),existing:existingCount,duplicate_source:inSourceDuplicates,held_malformed:skippedMalformed
     }),{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});}
     catch{/* The next execution may repeat one reconciliation safely. */}
    }
    return {status:"already_imported_or_held",source_rows:source.rows.length,existing:existingCount,skipped_malformed:skippedMalformed,source_duplicates:inSourceDuplicates,imported:0};
  }
  const writes=batch.map(r=>db.prepare(
    "INSERT OR IGNORE INTO acquisition_prospects (id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,status,idempotency_key,created_by)"+
    " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'none',?,'needs_permission',?,'system:owner_research')"
  ).bind(crypto.randomUUID(),r.organization_name,r.contact_name||null,r.contact_email||null,r.contact_role||null,r.website_url||null,r.sector,r.state||null,r.source_type,r.source_url,r.source_checked_at,r.verified_facts,r.hypotheses,r.contact_evidence,r.idempotency_key));
  const result=await db.batch(writes);
  const imported=(result||[]).reduce((n,x)=>n+(Number(x.meta?.changes||0)),0);
  return {status:"research_only_import",source_rows:source.rows.length,attempted:batch.length,imported,remaining_candidates_estimate:Math.max(0,candidates.length-batch.length),existing:existingCount,skipped_malformed:skippedMalformed,source_duplicates:inSourceDuplicates,marketing_send_ready:0,marketing_sent:0};
}
