import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { LIBRARY_STUDIO_PREFIX, validateStudioLibraryItem, heldStudioMetadata } from "../../studio-library-intake.mjs";
import {loadPrivateStudioCatalogues} from "../../private-studio-catalogues.mjs";
import { sha256 } from "../../social-content-policy.mjs";
import { screenRecentStudioCandidates } from "../../studio-candidate-version-policy.mjs";
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type E=Env&{DB:D1Database};
const auth=async(request:Request,env:E)=>isOwnerApplicationHost(new URL(request.url).hostname)&&Boolean(await requireOwner(request,env));
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return response({error:"Owner access required."},401);
 try{
  const catalogues=await loadPrivateStudioCatalogues(env.EWM_MEDIA);
  if(!catalogues)return response({error:"Protected Studio inventory unavailable; no source state is certified."},503);
  const {HISTORICAL_KNOWLEDGE_SOURCES,STUDIO_REFERENCE_PACKS,PUBLIC_KNOWLEDGE_SOURCES}=catalogues["studio-knowledge-catalog"].values;
  const {EXISTING_HELD_STUDIO_SOURCES,INVENTORY_OBSERVED_AT}=catalogues["studio-source-inventory"].values;
  const {RECENT_HELD_STUDIO_CANDIDATES,RECENT_LIBRARY_SOURCE_OBSERVED_AT}=catalogues["studio-recent-library-candidates"].values;
  const records=await env.DB.prepare("SELECT id,revision,concept,status,created_at,caveats_json,created_by FROM social_creatives WHERE id LIKE 'lib-%' AND revision=(SELECT MAX(c.revision) FROM social_creatives c WHERE c.id=social_creatives.id) ORDER BY created_at DESC LIMIT 300").all();
  // These were found in actual saved Library intake files, not invented sample media.
  // Compute the exact same deduplication key as owner-confirmed POST intake.
  // Do not retrieve media bytes, grant approval, change a record or schedule a post.
  const registeredIds=new Set((records.results||[]).map((row:any)=>String(row.id)));
  const recent_source_candidates=[];
  for(const candidate of screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)){
   const checked=validateStudioLibraryItem(candidate);
   if(!checked.ok)continue;
   const v=checked.value;
   const stable="lib-"+(await sha256([v.kind,v.source_id,v.library_path,v.asset_member,v.source_sha256].join("\n"))).slice(0,32);
   recent_source_candidates.push({...v,intake_file:candidate.intake_file,
    registered:registeredIds.has(stable),crm_source_id:stable,review_state:"source_only_held",
    review_registration_state:candidate.review_registration_state,
    superseded_by:candidate.superseded_by,eligible_for_owner_intake:candidate.eligible_for_owner_intake});
  }
  return response({observed_at:new Date().toISOString(),folder:LIBRARY_STUDIO_PREFIX,reference_packs:STUDIO_REFERENCE_PACKS,
   knowledge_sources:HISTORICAL_KNOWLEDGE_SOURCES,public_reference_topics:PUBLIC_KNOWLEDGE_SOURCES,
   source_inventory:EXISTING_HELD_STUDIO_SOURCES, source_inventory_observed_at:INVENTORY_OBSERVED_AT,
   recent_source_candidates, recent_source_observed_at:RECENT_LIBRARY_SOURCE_OBSERVED_AT,
   recent_source_evidence:"original_library_intake_manifest_metadata_only",
   recent_source_notices:{media_bytes_transferred:false,factual_claims_verified:false,owner_approval_transferred:false,posts_scheduled:false},
   scheduled_held_intake:{
    imported_count_in_current_window:(records.results||[]).filter((x:any)=>x.created_by==="system:scheduled-studio-intake").length,
    source:"production_social_creatives_created_by",
    window_limit:300,
    proof_of_worker_version:false,
    note:"This is database evidence of scheduled-source insertions, not evidence of hosted media or approvals."
   },
   crm_imports:(records.results||[]).map((x:any)=>({id:x.id,revision:x.revision,title:x.concept,status:x.status,created_at:x.created_at,
   caveats:JSON.parse(x.caveats_json||"[]")})),
   bridge:"owner_confirmed_manifest_metadata_only",media_files_copied:0,automatic_publishing:false,
   note:"Imported candidates are HELD in the existing Social workspace. Original Library files are not transferred or made public."});
 }catch{return response({error:"The owner library register is unavailable; no source files were changed."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const owner=isOwnerApplicationHost(new URL(request.url).hostname)?await requireOwner(request,env):null;
 if(!owner)return response({error:"Owner access required."},401);
 const url=new URL(request.url);
 if(request.headers.get("origin")!==url.origin)return response({error:"Same-origin owner action required."},403);
 if(!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("content-type")||""))return response({error:"Use the secure CRM JSON import."},415);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).length>24000)return response({error:"Import batch is too large."},413);
  let body:any;try{body=JSON.parse(raw)}catch{return response({error:"Invalid import JSON."},400)}
  if(body?.action!=="intake_library_candidates"||!Array.isArray(body.items)||!body.items.length||body.items.length>25)
   return response({error:"Choose one to 25 reviewed source manifest entries."},400);
  // Fail the entire batch before any write if a row is invalid.
  const checked=body.items.map(validateStudioLibraryItem);
  const first=checked.find((x:any)=>!x.ok);
  if(first)return response({error:first.error,imported:0},400);
  let imported=0,duplicates=0;
  const records=[] as {id:string;title:string;status:string}[];
  for(const entry of checked){
   const v=(entry as any).value;
   const stable="lib-"+(await sha256([v.kind,v.source_id,v.library_path,v.asset_member,v.source_sha256].join("\n"))).slice(0,32);
   const meta=heldStudioMetadata(v);
   const result=await env.DB.prepare(
    "INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_by) "+
    "VALUES (?,1,?,?,?,?,?,?,'held',?) ON CONFLICT(id,revision) DO NOTHING"
   ).bind(stable,v.title,meta.audience,meta.objective,"https://energywithmark.com.au/",meta.research_json,meta.caveats_json,owner.email).run();
   if(Number(result.meta?.changes||0)>0)imported++;else duplicates++;
   records.push({id:stable,title:v.title,status:"held_not_approved"});
  }
  return response({ok:true,received:checked.length,imported,duplicates,records,original_files_unchanged:true,
   asset_bytes_imported:0,outbound_messages:0,posts_scheduled:0,posts_published:0,source_evidence_verified:false,owner_approval_transferred:false},200);
 }catch(error){console.error("Studio source intake failed",error instanceof Error?error.name:"unknown");
  return response({error:"Could not complete the intake. Recheck the saved catalog before retrying; nothing was published."},503);}
};
