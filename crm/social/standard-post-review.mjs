// Simple review of finished non-presenter social posts using the EXISTING
// exact-asset batch approval API. Never publishes, schedules or infers rights.
// Regular image/graphic posts share the same owner Review Posts screen as videos.
const root=document.getElementById("ewm-standard-post-review");
if(root){
 const status=document.getElementById("ewm-standard-post-status");
 const pendingList=document.getElementById("ewm-standard-post-pending");
 const newList=document.getElementById("ewm-standard-post-candidates");
 const refreshButton=document.getElementById("ewm-standard-post-refresh");
 const text=(tag,value,cls)=>{
  const el=document.createElement(tag);
  if(value!==undefined)el.textContent=String(value);
  if(cls)el.className=cls;
  return el;
 };
 let running=false,loadSequence=0,lastQueueFingerprint=null,lastHeldCount=0;
 const autoPreparationAttempted=new Set();
 const knownPlatforms={facebook:"Facebook",instagram:"Instagram",tiktok:"TikTok",youtube:"YouTube"};
 const safeMedia=value=>{
  try{
   const u=new URL(String(value||""));
   const host=u.hostname.toLowerCase();
   if(u.protocol!=="https:"||u.username||u.password||u.hash||
      !(host==="energywithmark.com.au"||host==="energy-with-mark-business.pages.dev"||
        host.endsWith(".energy-with-mark-business.pages.dev")))return null;
   // A not-yet-approved Studio image is intentionally NOT publicly served.
   // Preview that exact image via the owner-protected private endpoint only.
   if(host==="energywithmark.com.au"){
    const match=/^\/api\/social-post-media\/([a-f0-9]{64})\.(png|jpg)$/.exec(u.pathname);
    if(match&&!u.search)return "/api/crm/artwork-preview/"+match[1]+"."+match[2];
    const video=/^\/api\/social-video-media\/([a-f0-9]{64})\.mp4$/.exec(u.pathname);
    if(video&&!u.search)return "/api/crm/media-preview/"+video[1]+".mp4";
   }
   return u.href;
  }catch{return null;}
 };
 async function api(url,options={}){
  const response=await fetch(url,{
   credentials:"same-origin",cache:"no-store",
   headers:{"accept":"application/json",...(options.headers||{})},...options
  });
  if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
   throw Error("Sign in to Energy With Mark to review saved posts.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||"The exact post could not be checked.");
  return data;
 }
 const post=body=>api("/api/crm/social-workspace",{
  method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)
 });
 const busy=async(button,work)=>{
  if(running)return;
  running=true;button.disabled=true;
  try{await work();}
  catch(error){status.textContent=error instanceof Error?error.message:"The decision could not be saved. Nothing was scheduled.";}
  finally{running=false;button.disabled=false;}
 };
 function media(item,controls){
  const url=safeMedia(item.asset_url);
  const wrapper=text("div",undefined,"ewm-standard-media");
  if(!url){
   wrapper.append(text("p","This picture is not available from the approved business website. The post cannot be approved."));
   controls.invalid=true;return wrapper;
  }
  if(item.media_type==="video"){
   const video=text("video");video.controls=true;video.preload="metadata";
   video.playsInline=true;video.setAttribute("aria-label",item.alt_text||"Finished social video");
   video.addEventListener("error",()=>{controls.invalid=true;controls.sync();});
   video.addEventListener("loadedmetadata",()=>{controls.loaded++;controls.sync();});
   video.src=url;wrapper.append(video);
  }else if(item.media_type==="image"){
   const img=text("img");img.alt=item.alt_text||"Finished social artwork";
   img.loading="lazy";
   img.addEventListener("error",()=>{controls.invalid=true;controls.sync();});
   img.addEventListener("load",()=>{controls.loaded++;controls.sync();});
   img.src=url;wrapper.append(img);
  }else{
   controls.invalid=true;wrapper.append(text("p","Unknown media type. Review held."));
  }
  return wrapper;
 }
 function exactBatchCard(record){
  const card=text("article",undefined,"ewm-standard-post-card");
  card.append(text("h4","Finished post · "+record.items.length+" platform version"+(record.items.length===1?"":"s")));
  const controls={loaded:0,invalid:false,total:record.items.length,sync:()=>{}};
  const approval=text("button","Approve this exact post for later scheduling","ewm-standard-approve");
  approval.type="button";approval.disabled=true;
  const message=text("p","Checking that every image or video can be opened…","ewm-standard-card-status");
  message.setAttribute("role","status");
  controls.sync=()=>{
   const ready=controls.loaded===controls.total&&!controls.invalid&&record.ready;
   approval.disabled=!ready||running;
   message.textContent=controls.invalid?"One media file could not be opened. Approval is held.":
    !record.ready?"This content is held because its source or publishing time needs updating.":
    ready?"Ready for your one-click decision. No post is scheduled by this action.":
    "Loading the exact finished artwork or video…";
  };
  for(const item of record.items){
   const part=text("section",undefined,"ewm-standard-platform");
   part.append(text("h5",(knownPlatforms[item.platform]||item.platform||"Platform")+" · "+(item.account_label||"Business account")));
   if(item.title)part.append(text("p",item.title,"ewm-standard-title"));
   part.append(text("p",item.body||"No caption","ewm-standard-caption"));
   if(Array.isArray(item.hashtags)&&item.hashtags.length)
    part.append(text("p",item.hashtags.join(" "),"ewm-standard-hashtags"));
   const when=Date.parse(item.publish_at);
   part.append(text("p",Number.isFinite(when)?"Proposed time: "+new Date(when).toLocaleString("en-AU",{timeZone:"Australia/Melbourne"}):"Publishing time not confirmed","ewm-standard-metadata"));
   part.append(media(item,controls));
   const extra=text("details");extra.append(text("summary","Artwork rights and source details"));
   extra.append(text("p","Rights basis: "+(item.rights_basis||"Not recorded")));
   extra.append(text("p","Evidence: "+(item.rights_evidence||"Not recorded")));
   extra.append(text("p","Destination: "+(item.account_id||"Not confirmed")));
   part.append(extra);card.append(part);
  }
  const footer=text("p","Approving an exact Studio artwork post may make that image accessible to the publishing service at its approved business link. The post is NOT scheduled or published by this click. Provider results must be checked separately.","ewm-standard-note");
  card.append(footer,message);
  if(record.ready){
   approval.addEventListener("click",()=>void busy(approval,async()=>{
    // Read back the exact reviewed package from the guarded server immediately
    // before approval; never trust only a previously rendered hash.
    const current=await api("/api/crm/social-workspace?batch_review="+encodeURIComponent(record.id));
    if(current.status!=="pending_owner_approval"||current.approval_readiness!=="current"||
       current.manifest_sha256!==record.hash||!current.batch_review||
       current.batch_review.batch_id!==record.id)
     throw Error("The saved content changed. Refresh and review the updated version.");
    const result=await post({action:"approve_batch",batch_id:record.id,manifest_sha256:record.hash});
    if(result.status!=="approved_pending_handoff"||result.manifest_sha256!==record.hash)
     throw Error("Approval could not be confirmed. No scheduling is assumed.");
    status.textContent="The exact finished post was approved for scheduling. It has not been posted.";
    document.dispatchEvent(new Event("ewm-social-updated"));
    await load(true);
   }));
   card.append(approval);
  }else{
   const reason=(record.reasons||[]).join(" ");
   card.append(text("p","Needs fresh source or timing review. "+reason,"ewm-standard-held"));
  }
  controls.sync();
  return card;
 }
 async function readPending(batch){
  try{
   const data=await api("/api/crm/social-workspace?batch_review="+encodeURIComponent(batch.id));
   if(data.status!=="pending_owner_approval"||data.batch_review?.batch_id!==batch.id||
      !Array.isArray(data.batch_review?.items)||!data.batch_review.items.length)
    throw Error("The exact saved post is not available.");
   return {id:batch.id,hash:data.manifest_sha256,items:data.batch_review.items,
    ready:data.approval_readiness==="current",reasons:data.approval_hold_reasons||[]};
  }catch(error){return {id:batch.id,error:error instanceof Error?error.message:"Cannot verify this pending post."};}
 }
 function renderCandidateGroup(items){
  const box=text("article",undefined,"ewm-standard-candidate");
  const concept=items[0].concept||"Artwork post";
  const platformLabels=[...new Set(items.map(x=>knownPlatforms[x.platform]||x.platform))];
  box.append(text("h4",concept),text("p",platformLabels.join(" · ")));
  box.append(text("p","Finished versions have been recorded. Check the exact artwork and captions before you approve; the original file and prior producer evidence must match.","ewm-standard-note"));
  const open=text("button","Prepare this post for review","ewm-standard-prepare");open.type="button";
  open.addEventListener("click",()=>void busy(open,async()=>{
   status.textContent="Matching the exact finished file, its saved production evidence and approved posting time…";
   const data=await post({action:"prepare_batch",variant_ids:items.map(x=>x.id)});
   if(data.status!=="pending_owner_approval"||!data.batch_id)
    throw Error("The system could not prepare an exact post. Nothing was approved.");
   const record=await readPending({id:data.batch_id});
   if(record.error)throw Error(record.error);
   pendingList.prepend(exactBatchCard(record));
   // Avoid preparing the same exact variants twice while keeping the prior
   // source information available for history in All tools.
   box.remove();
   status.textContent="Review the full finished post above, then approve once if it is correct.";
   pendingList.scrollIntoView({block:"start",behavior:"smooth"});
   document.dispatchEvent(new Event("ewm-social-updated"));
  }));
  box.append(open);return box;
 }
 async function load(force=false){
  if(running&&!force)return;
  const seq=++loadSequence;
  status.textContent="Checking finished artwork and platform posts…";
  const pendingNext=document.createDocumentFragment(),newNext=document.createDocumentFragment();
  try{
   // The lightweight pending queue is the approval authority. Optional full
   // catalogue problems must not make a saved batch disappear from Review.
   const queue=await api("/api/crm/social-workspace?pending_review=1");
   if(seq!==loadSequence)return;
   if(!Array.isArray(queue.batches))
    throw Error("The live pending-approval queue could not be verified.");
   lastQueueFingerprint=JSON.stringify(queue.batches.map(b=>[b.id,b.status,b.manifest_sha256]));
   const pending=queue.batches.filter(x=>x.status==="pending_owner_approval");
   const displayed=await Promise.all(pending.slice(0,12).map(readPending));
   if(seq!==loadSequence)return;
   const ready=displayed.filter(rec=>!rec.error&&rec.ready===true);
   const held=displayed.filter(rec=>rec.error||rec.ready!==true);
   lastHeldCount=held.length;
   for(const rec of ready)pendingNext.append(exactBatchCard(rec));
   for(const rec of held){
    const card=text("article",undefined,"ewm-standard-post-card");
    card.append(text("h4","Saved post awaiting checks"));
    card.append(text("p","Approval batch: "+rec.id,"ewm-standard-metadata"));
    card.append(text("p",rec.error||
     (Array.isArray(rec.reasons)&&rec.reasons.length?rec.reasons.join(" "):
      "The saved post needs source, file or posting-time verification."),
     "ewm-standard-held"));
    card.append(text("p","The post is saved; nothing was approved or scheduled.",
     "ewm-standard-note"));
    pendingNext.append(card);
   }
   if(pending.length>12)
    pendingNext.append(text("p",pending.length-12+" more pending batches are available in All tools.","ewm-standard-note"));
   // Only unbatched, optional artwork suggestions use the larger workspace.
   const data=await api("/api/crm/social-workspace").catch(()=>({variants:[]}));
   if(seq!==loadSequence)return;
   if(!Array.isArray(data.variants))data.variants=[];
   const groups=new Map();
   for(const item of data.variants){
    if(item.media_type!=="image"||Number(item.already_batched)===1||
       !item.creative_id||!item.id||!item.asset_url)continue;
    const key=item.creative_id+":"+item.revision;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
   }
   const candidates=[...groups.values()].filter(g=>g.length&&g.length<=10);
   for(const group of candidates.slice(0,12))newNext.append(renderCandidateGroup(group));
   if(candidates.length>12)newNext.append(text("p","Additional saved posts are in All tools.","ewm-standard-note"));
   if(!pending.length)pendingNext.append(text("p","No saved image or graphic posts currently await approval.","ewm-standard-empty"));
   if(!candidates.length)newNext.append(text("p","No new verified artwork versions have been recorded for preparing review. The research and artwork programmes may still be working.","ewm-standard-empty"));
   pendingList.replaceChildren(pendingNext);newList.replaceChildren(newNext);
   status.textContent=pending.length+" saved batch"+(pending.length===1?"":"es")+" awaiting review · "+
    ready.length+" ready to approve · "+held.length+" needing a safe check · "+
    candidates.length+" unbatched artwork version"+(candidates.length===1?"":"s")+
    ". Nothing here has been scheduled.";
   // Routine production preparation needs no owner approval. Use ONLY the
   // existing exact media/rights/timing verifier on the authenticated server.
   // Do not auto-prepare historic, already batched or unverified versions.
   const autoGroups=candidates.filter(g=>{
    const key=g[0].creative_id+":"+g[0].revision;
    return !autoPreparationAttempted.has(key);
   }).slice(0,4);
   let autoReady=0,autoHeld=0;
   for(const group of autoGroups){
    const key=group[0].creative_id+":"+group[0].revision;
    autoPreparationAttempted.add(key);
    try{
     const result=await post({action:"prepare_batch",variant_ids:group.map(x=>x.id)});
     if(result.status==="pending_owner_approval"&&result.batch_id)autoReady++;
     else autoHeld++;
    }catch{autoHeld++;}
   }
   if(autoReady){
    status.textContent="Automatically prepared "+autoReady+" complete image post"+
     (autoReady===1?"":"s")+" for your approval. Nothing approved or scheduled."+
     (autoHeld?" "+autoHeld+" held for further production checks.":"");
    await load(true);
    document.dispatchEvent(new Event("ewm-social-updated"));
   }else if(autoHeld){
    status.textContent+= " "+autoHeld+" source group"+(autoHeld===1?" needs":"s need")+
     " media, rights or publishing-time checks before review.";
   }
  }catch(error){
   if(seq!==loadSequence)return;
   status.textContent=(error instanceof Error?error.message:"Could not load finished posts.")+
    " No content was approved or scheduled.";
   pendingList.replaceChildren();newList.replaceChildren();
  }
 }
 // The Worker delivers without any browser notification. Poll the
 // lightweight approval ledger only on visible Review pages, and reload the
 // full screen only if the saved batch identities or hashes actually change.
 async function checkForNewApprovals(){
  if(document.visibilityState!=="visible"||running)return;
  const hash=String(window.location.hash||"");
  if(hash&&!hash.includes("view=review"))return;
  try{
   const queue=await api("/api/crm/social-workspace?pending_review=1");
   if(!Array.isArray(queue.batches))return;
   const fingerprint=JSON.stringify(queue.batches.map(b=>[b.id,b.status,b.manifest_sha256]));
   // A held record can become current after a time-zone boundary or server
   // repair without any change to its batch ID or immutable content hash.
   if(fingerprint!==lastQueueFingerprint||lastHeldCount>0)await load();
  }catch{
   // A temporary network failure never erases the last verified review card.
   // The owner also retains a manual Refresh button.
  }
 }
 refreshButton?.addEventListener("click",()=>void load());
 document.addEventListener("ewm-social-updated",()=>{if(!running)void load();});
 document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible")void checkForNewApprovals();
 });
 window.addEventListener("focus",()=>void checkForNewApprovals());
 window.addEventListener("hashchange",()=>void checkForNewApprovals());
 window.setInterval(()=>void checkForNewApprovals(),120000);
 void load();
}
