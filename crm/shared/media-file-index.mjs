// A file reference is not a file. This reader combines source metadata with
// exact-file verification from the existing protected Social staging endpoints.
// Read-only. It cannot approve, transfer, schedule, publish or send content.
const endpoints={source:"/api/crm/studio-library",video:"/api/crm/media-staging",art:"/api/crm/artwork-staging"};
async function readJson(path){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
  throw Error("Sign in to Energy With Mark before searching its private files.");
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(String(data.error||"File records could not be read.").slice(0,240));
 return data;
}
function safePreview(raw){
 try{
  const u=new URL(String(raw||""),location.origin);
  if(u.origin!==location.origin||!/^\/api\/crm\/(?:media-preview|artwork-preview)\/[a-f0-9]{64}\.(?:mp4|png|jpe?g)$/.test(u.pathname))return null;
  return u.pathname;
 }catch{return null;}
}
const normalized=s=>String(s||"").toLowerCase().trim();
export function searchMediaRecords(records,query,kind="all"){
 const tokens=normalized(query).slice(0,120).split(/\s+/).filter(Boolean);
 return (records||[]).filter(x=>
  (kind==="all"||x.kind===kind)&&tokens.every(token=>
    normalized([x.title,x.source_id,x.kind,x.filename].join(" ")).includes(token)));
}
export async function getPrivateMediaIndex(){
 const checked=await Promise.allSettled([readJson(endpoints.source),readJson(endpoints.video),readJson(endpoints.art)]);
 if(checked[0].status!=="fulfilled")throw Error(checked[0].reason?.message||"Source register unavailable.");
 const source=checked[0].value;
 const videos=checked[1].status==="fulfilled"?checked[1].value:null;
 const arts=checked[2].status==="fulfilled"?checked[2].value:null;
 const indexed=new Map();
 const key=(kind,id,hash)=>[kind,id||"",hash||""].join("|");
 function insert(rec){
  const id=key(rec.kind,rec.source_id,rec.sha256);
  const existing=indexed.get(id);
  if(existing){
   indexed.set(id,{...existing,...rec,
    registered:Boolean(rec.registered||existing.registered),
    hosted:Boolean(rec.hosted||existing.hosted),
    preview_url:rec.preview_url||existing.preview_url,
    transfer_available:Boolean(rec.transfer_available||existing.transfer_available)});
  }else indexed.set(id,rec);
 }
 // Provider-confirmed private R2 file state always comes from staging, never
 // inferred from a title, old approval or manifest path.
 for(const [data,kind] of [[videos,"video"],[arts,"static_artwork"]]){
  for(const x of data?.items||[]){
   const id=String(x.source_id||"");
   if(!id)continue;
   const preview=safePreview(x.url||x.owner_preview_url);
   insert({kind,source_id:id,title:String(x.title||id),sha256:String(x.sha256||x.source_sha256||""),
    filename:String(x.filename||""),registered:false,
    hosted:x.hosted===true&&Boolean(preview),preview_url:x.hosted===true?preview:null,
    blocked:Boolean(x.visual_hold||x.ambiguous_hash),
    transfer_available:!x.visual_hold&&!x.ambiguous_hash,
    current:true,origin:"verified_staging"});
  }
 }
 for(const x of source.recent_source_candidates||[]){
  const id=String(x.source_id||"");
  if(!id||!["video","static_artwork"].includes(x.kind))continue;
  insert({kind:x.kind,source_id:id,title:String(x.title||id),
   sha256:String(x.source_sha256||""),filename:String(x.asset_member||x.library_path||"").split("/").pop(),
   registered:x.registered===true,hosted:false,preview_url:null,
   blocked:x.eligible_for_owner_intake!==true,current:x.eligible_for_owner_intake===true,
   transfer_available:false,
   origin:"recent_source"});
 }
 // Earlier manifest metadata is retained for research and search, but the
 // underlying exact MP4/PNG is never falsely represented as present.
 for(const x of source.crm_imports||[]){
  const id=String(x.id||"");
  if(!id)continue;
  const marker=String((x.caveats||[]).find(v=>String(v).includes("Library provenance ID:"))||"");
  const matched=/Library provenance ID:\s*([^;\s]+)/.exec(marker);
  const original=matched?.[1]||id;
  const hashMatch=/candidate asset SHA-256\s+([a-f0-9]{64})/i.exec(marker);
  const digest=hashMatch?.[1]?.toLowerCase()||"";
  const known=[...indexed.values()].find(r=>r.source_id===original&&(!digest||r.sha256===digest));
  if(known){known.registered=true;continue;}
  const kind=String((x.caveats||[]).join(" ")).toLowerCase().includes("video")?"video":"static_artwork";
  insert({kind,source_id:original,title:String(x.title||original),sha256:digest,filename:"",
   registered:true,hosted:false,preview_url:null,blocked:false,current:false,transfer_available:false,origin:"historical_source"});
 }
 const items=[...indexed.values()].sort((a,b)=>Number(b.hosted)-Number(a.hosted)||Number(b.current)-Number(a.current)||
  a.title.localeCompare(b.title,"en-AU"));
 return {items,verified_hosted:items.filter(x=>x.hosted).length,
  reference_only:items.filter(x=>!x.hosted).length,
  source_registry_count:(source.crm_imports||[]).length,
  reference_packs:(source.reference_packs||[]).map(p=>({
   id:String(p.id||""),title:String(p.title||p.id||"Older source pack"),
   source_path:String(p.source_path||""),manifest:String(p.manifest||""),
   status:String(p.status||"historical_reference_only")
  })),
  video_storage_checked:videos!==null,artwork_storage_checked:arts!==null,
  warning:"Source names are not proof of file availability. Only verified private previews identify media stored in this CRM."};
}
