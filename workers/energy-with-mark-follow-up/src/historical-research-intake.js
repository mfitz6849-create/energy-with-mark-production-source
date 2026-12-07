// Guarded original-file recovery into the ONE existing CRM/Knowledge Hub.
// A private source snapshot is NOT independently authenticated Library content,
// current fact verification, marketing contact permission, or publication approval.
const MANIFEST_KEY="owner/knowledge-hub/archive/research-source-inventory-2026-11-13.json";
const MAX_SOURCE_BYTES=120000;
const ID=/^file_[0-9a-f]{32}$/;
const HASH=/^[0-9a-f]{64}$/;
const TYPES=new Map([[".md","text/markdown"],[".txt","text/plain"],[".csv","text/csv"],[".json","application/json"],[".jsonl","application/x-ndjson"]]);
async function sha(bytes){
 const d=await crypto.subtle.digest("SHA-256",bytes);
 return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
const safeFail=(reason)=>({ok:false,reason});
export async function validateHistoricalSourcePackage(input,manifest){
 if(!input||input.schema!=="ewm-historical-research-source-v1"||
  typeof input.source_id!=="string"||!ID.test(input.source_id)||
  typeof input.content!=="string"||typeof input.file_name!=="string"||
  typeof input.library_path!=="string"||
  !HASH.test(String(input.content_sha256||"")))return safeFail("invalid_source_package");
 const expected=(manifest?.complete===true&&manifest.schema==="ewm-knowledge-hub-source-inventory-v1"&&Array.isArray(manifest.sources))?
  manifest.sources.find(x=>x.source_id===input.source_id):null;
 if(!expected||input.file_name!==expected.file_name||input.library_path!==expected.library_path)
  return safeFail("source_not_in_original_inventory");
 const ext=input.file_name.slice(input.file_name.lastIndexOf(".")).toLowerCase();
 if(!TYPES.has(ext))return safeFail("source_type_not_supported");
 const bytes=new TextEncoder().encode(input.content);
 if(bytes.length<100||bytes.length>MAX_SOURCE_BYTES)return safeFail("source_size_out_of_bounds");
 const hash=await sha(bytes);
 if(hash!==input.content_sha256.toLowerCase())return safeFail("content_digest_mismatch");
 const preview=typeof input.review_note==="string"?input.review_note.trim().slice(0,400):"";
 return {ok:true,source_id:input.source_id,file_name:expected.file_name,
  library_path:expected.library_path,category:expected.category,bytes,hash,
  type:TYPES.get(ext),review_note:preview,
  key:"owner/knowledge-hub/recovered-sources/"+input.source_id+"/"+hash+ext};
}
async function getManifest(media){
 const file=await media.get(MANIFEST_KEY);
 if(!file)return null;
 const manifest=JSON.parse(await file.text());
 if(manifest.schema!=="ewm-knowledge-hub-source-inventory-v1"||
  manifest.complete!==true||manifest.source_count!==manifest.sources?.length)return null;
 return manifest;
}
export async function reconcileHeldHistoricalResearch(env){
 if(!env?.DB?.prepare||!env?.EWM_MEDIA?.get)return {status:"unavailable",processed:0};
 const pending=await env.DB.prepare("SELECT transfer_id,held_payload FROM ewm_internal_transfer_receipts WHERE kind='historical_research' AND state='held' AND reason='requires_normal_workflow_validation' ORDER BY received_at ASC LIMIT 2").all();
 if(pending.success===false)return {status:"unavailable",processed:0};
 if(!pending.results?.length)return {status:"no_new_originals",processed:0,staged:0,existing:0,held:0};
 let manifest;
 try{manifest=await getManifest(env.EWM_MEDIA)}catch{manifest=null}
 if(!manifest)return {status:"original_inventory_unavailable",processed:0};
 let processed=0,staged=0,existing=0,held=0;
 for(const item of pending.results){
  let input;try{input=JSON.parse(item.held_payload)}catch{input=null}
  const checked=await validateHistoricalSourcePackage(input,manifest);
  let reason=checked.ok?"historical_source_staged_for_review":checked.reason;
  if(checked.ok){
   const idempotency="historical-review:"+checked.source_id;
   try{
    const old=await env.DB.prepare("SELECT evidence_json FROM ewm_native_agent_jobs WHERE idempotency_key=? AND kind='historical_research_review' LIMIT 1").bind(idempotency).first();
    if(old){
     let evidence={};try{evidence=JSON.parse(old.evidence_json)}catch{}
     if(evidence.content_sha256!==checked.hash)reason="historical_source_conflict_requires_review";
     else{reason="historical_source_already_staged";existing++}
    }else{
     await env.EWM_MEDIA.put(checked.key,checked.bytes,{
      httpMetadata:{contentType:checked.type,cacheControl:"private, no-store"},
      customMetadata:{source_id:checked.source_id,content_sha256:checked.hash,
       status:"staged_not_current_evidence"}});
     const proof=await env.EWM_MEDIA.head(checked.key);
     if(!proof||proof.size!==checked.bytes.length||
       proof.customMetadata?.content_sha256!==checked.hash)throw Error("private_snapshot_readback_failed");
     const evidence=JSON.stringify({
      file_id:checked.source_id,library_path:checked.library_path,file_name:checked.file_name,
      source_category:checked.category,content_sha256:checked.hash,
      snapshot_key:checked.key,bytes:checked.bytes.length,
      original_library_bytes_independently_authenticated:false,
      current_facts_verified:false,contact_eligibility:false,customer_contact_authorized:false,
      status:"source_content_staged_for_specialist_review",review_note:checked.review_note
     });
     const agent=checked.category==="national_prospect_research_evidence"?"sales_growth":"knowledge_research";
     const done=await env.DB.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,source_url,evidence_json) VALUES(?,?,?,?, 'delegated', ?, ?, 'historical_research_review', ?, NULL, ?)").bind(
      crypto.randomUUID(),agent,"Review original: "+checked.file_name.slice(0,90),
      "Original file content is privately staged. Compare its evidence with existing CRM records and official sources. Deduplicate organisation and venue aliases, retain holds and source links. Never approve a contact, send, post, grant claim or customer advice from an archive alone.",
      checked.category==="historical_research_notes"?2:3,"/crm/library/",idempotency,evidence).run();
     if(Number(done.meta?.changes||0)===1)staged++;
     else{reason="historical_source_already_staged";existing++}
    }
   }catch{reason="historical_source_storage_unavailable"}
  }
  const updated=await env.DB.prepare("UPDATE ewm_internal_transfer_receipts SET reason=? WHERE transfer_id=? AND kind='historical_research' AND state='held' AND reason='requires_normal_workflow_validation'").bind(reason,item.transfer_id).run();
  if(Number(updated.meta?.changes||0)===1){processed++;if(!["historical_source_staged_for_review","historical_source_already_staged"].includes(reason))held++;}
 }
 return {status:"checked",processed,staged,existing,held,
  verified_contact_ready:0,customer_emails_sent:0,
  source_facts_claimed_current:0,website_posts_published:0};
}
