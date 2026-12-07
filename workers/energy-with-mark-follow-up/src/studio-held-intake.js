import {loadPrivateStudioPolicy} from "../../../functions/private-studio-catalogues.mjs";
import { screenRecentStudioCandidates } from "../../../functions/studio-candidate-version-policy.mjs";
import { validateStudioLibraryItem, heldStudioMetadata } from "../../../functions/studio-library-intake.mjs";
import { sha256 } from "../../../functions/social-content-policy.mjs";

// A small, independent, metadata-only Production intake.
// Never fetches Library file bytes, modifies rights, approves variants,
// schedules posts, or sends email. All source records remain HELD.
// Use the same deterministic ID and validation as the signed-in owner intake.
export async function runScheduledStudioHeldIntake(env) {
 if(!env?.DB?.prepare)return {status:"database_missing",checked:0,imported:0};
 if(env.EWM_WORKER_PREVIEW==="isolated"||env.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",checked:0,imported:0};
 const ready=await env.DB.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' AND name='social_creatives' LIMIT 1"
 ).first();
 if(!ready?.name)return {status:"schema_pending",checked:0,imported:0};
 const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
 if(!policy)return {status:"protected_catalogue_unavailable",checked:0,imported:0};
 const {RECENT_HELD_STUDIO_CANDIDATES}=policy;
 const selected=screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
  .filter(source=>source.eligible_for_owner_intake);
 if(selected.length>200)return {status:"catalog_too_large",checked:0,imported:0};
 const candidates=[];
 for(const original of selected) {
  const checked=validateStudioLibraryItem(original);
  if(!checked.ok)continue;
  const c=checked.value;
  const id="lib-"+(await sha256([c.kind,c.source_id,c.library_path,
   c.asset_member,c.source_sha256].join("\n"))).slice(0,32);
  candidates.push({id,c});
 }
 if(!candidates.length)return {status:"no_valid_sources",checked:0,imported:0};
 const keys=[...new Set(candidates.map(x=>x.id))];
 const placeholders=keys.map(()=>"?").join(",");
 const existing=await env.DB.prepare(
  "SELECT id FROM social_creatives WHERE id IN ("+placeholders+")"
 ).bind(...keys).all();
 if(existing.success===false)return {status:"lookup_failed",checked:0,imported:0};
 const seen=new Set((existing.results||[]).map(row=>String(row.id)));
 let imported=0,duplicates=0;
 for(const {id,c} of candidates) {
  if(seen.has(id)){duplicates++;continue;}
  const metadata=heldStudioMetadata(c);
  // The DB is the same Production D1 as the Pages CRM. Insert only missing,
  // deterministic, source-manifest metadata; ON CONFLICT prevents duplicates
  // if the owner page and Worker happen to register concurrently.
  const result=await env.DB.prepare(
   "INSERT INTO social_creatives "+
   "(id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_by) "+
   "VALUES (?,1,?,?,?,?,?,?,'held',?) ON CONFLICT(id,revision) DO NOTHING"
  ).bind(id,c.title,metadata.audience,metadata.objective,
   "https://energywithmark.com.au/",metadata.research_json,
   metadata.caveats_json,"system:scheduled-studio-intake").run();
  if(result.success===false)return {status:"write_failed",checked:candidates.length,imported,duplicates};
  if(Number(result.meta?.changes||0)>0)imported++;
  else duplicates++;
 }
 return {status:"held_metadata_only",checked:candidates.length,imported,duplicates,
  media_bytes_transferred:0,approved_posts:0,published_posts:0};
}
