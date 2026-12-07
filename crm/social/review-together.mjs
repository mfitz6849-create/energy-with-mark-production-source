// One owner action across exact fully displayed media/caption posts.
// Existing guarded server routes remain the only authorities for decisions.
// Each failed or changed item stays held. Nothing schedules or publishes.
const root=document.getElementById("ewm-review-together");
if(root){
 const status=document.getElementById("ewm-review-together-status");
 const list=document.getElementById("ewm-review-together-list");
 const approve=document.getElementById("ewm-review-together-approve");
 const refresh=document.getElementById("ewm-review-together-refresh");
 const already=document.getElementById("ewm-review-already-approved");
 const maxItems=8;
 let records=[],loading=false,saving=false,generation=0;
 const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
 async function api(url,init={}){
  const r=await fetch(url,{credentials:"same-origin",cache:"no-store",
   headers:{accept:"application/json",...(init.headers||{})},...init});
  if(r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
   throw Error("Owner sign-in needed.");
  const result=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(result.error||"The current post could not be verified.");
  return result;
 }
 const send=(url,data)=>api(url,{method:"POST",
  headers:{"content-type":"application/json"},body:JSON.stringify(data)});
 function mediaUrl(item){
  try{
   const url=new URL(String(item.asset_url||""),location.origin);
   if(url.username||url.password||url.hash||url.protocol!=="https:"||
    !["energywithmark.com.au","energy-with-mark-business.pages.dev"].includes(url.hostname) &&
    !url.hostname.endsWith(".energy-with-mark-business.pages.dev"))return null;
   const m=/^\/api\/social-post-media\/([0-9a-f]{64})\.(png|jpg)$/.exec(url.pathname);
   if(m&&url.hostname==="energywithmark.com.au"&&!url.search)
    return "/api/crm/artwork-preview/"+m[1]+"."+m[2];
   const video=/^\/api\/social-video-media\/([a-f0-9]{64})\.mp4$/.exec(url.pathname);
   if(video&&url.hostname==="energywithmark.com.au"&&!url.search)
    return "/api/crm/media-preview/"+video[1]+".mp4";
   return url.href;
  }catch{return null;}
 }
 function photo(node,src,kind,rec){
  if(!src){rec.failed=true;node.append(element("p","Original media preview unavailable. This post stays held."));return;}
  const media=element(kind==="video"?"video":"img");
  if(kind==="video"){media.controls=true;media.preload="metadata";media.playsInline=true;
   media.addEventListener("loadedmetadata",()=>{rec.loaded++;sync();});}
  else{media.loading="lazy";media.alt=rec.title||"Saved post artwork";
   media.addEventListener("load",()=>{rec.loaded++;sync();});}
  media.addEventListener("error",()=>{rec.failed=true;sync();});
  media.src=src;node.append(media);
 }
 function sync(){
  const ready=records.filter(r=>r.ready&&!r.failed&&r.loaded===r.total);
  approve.disabled=saving||loading||!ready.length;
  approve.textContent=ready.length?"Approve & publish "+ready.length+" ready post"+(ready.length===1?"":"s"):
   "No finished posts ready to approve";
 }
 function row(rec){
  const article=element("article",undefined,"ewm-review-together-item");
  article.append(element("h4",rec.title));
  article.append(element("p",rec.type==="video"?
   "One finished video and four captions. Your approval authorises publishing to the planned business accounts.":
   rec.items.length+" approved-destination caption version"+(rec.items.length===1?"":"s")+" — exact media and proposed publishing dates."));
  if(rec.type==="video"){
   const visual=element("div",undefined,"ewm-review-together-media");article.append(visual);
   photo(visual,rec.preview,"video",rec);
   for(const [network,caption] of Object.entries(rec.posts||{})){
    if(!caption||typeof caption!=="object")continue;
    const d=element("details"),label=element("summary",network+" — "+String(caption.title||rec.title));
    d.open=true; // Show the full approved words before a one-click batch decision.
    d.append(label,element("p",caption.body||"No caption"));
    article.append(d);
   }
   article.append(element("p","The production team must finish brand and rights checks before this approval is offered. One click grants publishing permission; platform scheduling is recorded separately."));
  }else{
   for(const item of rec.items){
    const block=element("section",undefined,"ewm-review-together-version");
    block.append(element("h5",String(item.platform||"Platform")+" — "+String(item.account_label||"Business account")));
    block.append(element("p",item.body||"No caption"));
    block.append(element("p","Proposed time: "+String(item.publish_at||"Not set")));
    const evidence=element("details");evidence.append(element("summary","Artwork rights and evidence"),
     element("p",String(item.rights_basis||"Not recorded")+" · "+String(item.rights_evidence||"Not recorded")));
    block.append(evidence);
    const visual=element("div",undefined,"ewm-review-together-media");
    photo(visual,mediaUrl(item),item.media_type,rec);block.append(visual);
    article.append(block);
   }
  }
  return article;
 }
 async function load(){
  const seq=++generation;loading=true;approve.disabled=true;
  status.textContent="Checking exact files, captions and pending review batches…";
  try{
   // Each source is independently useful. A temporarily unavailable D1
   // workspace must not hide three already saved R2 owner approvals.
   const checks=await Promise.allSettled([
    api("/api/crm/social-one-click-review"),
    api("/api/crm/social-workspace"),
    api("/api/crm/video-release-readiness"),
    api("/api/crm/social-publishing-results")
   ]);
   if(seq!==generation)return;
   const videos=checks[0].status==="fulfilled"?checks[0].value:null;
   const posts=checks[1].status==="fulfilled"?checks[1].value:null;
   const release=checks[2].status==="fulfilled"?checks[2].value:null;
   const provider=checks[3].status==="fulfilled"?checks[3].value:null;
   const scheduledBySource=new Map();
   for(const scheduled of provider?.scheduled_provider_records||[]){
    if(scheduled.provider_state!=="PENDING")continue;
    const k=String(scheduled.source_id||"");
    scheduledBySource.set(k,(scheduledBySource.get(k)||0)+1);
   }
   if(!videos&&!posts)throw Error("The current Social review records could not be checked.");
   const preflight=new Map((Array.isArray(release?.items)?release.items:[])
    .map(item=>[item.source_id,item]));
   const prepared=[];
   const approvedVideos=(Array.isArray(videos?.items)?videos.items:[])
    .filter(v=>v.status==="approved");
   const heldVideos=(Array.isArray(videos?.items)?videos.items:[])
    .filter(v=>v.status!=="approved"&&!v.owner_action_available);
   if(already){
    const fragment=document.createDocumentFragment();
    if(approvedVideos.length){
     const heading=element("h4",approvedVideos.length+" video and caption approval"+
      (approvedVideos.length===1?" is":"s are")+" saved — publishing checks still required");
     fragment.append(heading);
     fragment.append(element("p","Your previous approvals are saved. The production team must resolve any missing logo or rights evidence and choose suitable account and posting dates. You will not be asked to approve unchanged captions again."));
     const archive=document.createElement("details");archive.open=true;
     archive.append(element("summary","View the approved videos and remaining checks"));
     for(const video of approvedVideos){
      const block=element("div",undefined,"ewm-review-together-item");
      block.append(element("h5",video.title));
      const status=video.hosted?"Original video available privately.":"Original video not verified in private storage.";
      const numberScheduled=scheduledBySource.get(video.source_id)||0;
      block.append(element("p",status+" Your saved approval is valid. "+
       (numberScheduled?numberScheduled+" platform post"+(numberScheduled===1?" is":"s are")+
        " scheduled in Metricool. No further approval needed.":
        "Publishing remains with production; no second owner approval is required.")));
      if(video.private_preview_url){
       const original=document.createElement("video");
       original.controls=true;original.preload="metadata";original.playsInline=true;
       original.src=video.private_preview_url;
       original.setAttribute("aria-label",video.title+" original approved video");
       original.className="ewm-review-approved-video";
       block.append(original);
      }
      const preflightRecord=preflight.get(video.source_id);
      const reasons=Array.isArray(preflightRecord?.blockers)&&preflightRecord.blockers.length?
       preflightRecord.blockers:[
        "Confirm the current brand master, original video rights and its recorded source evidence.",
        "Prepare an independently verified public-compatible original and exact future platform posting orders."
       ];
      if(!preflightRecord)block.append(element("p","The detailed release checklist could not be checked. Publication stays held."));
      const ul=document.createElement("ul");
      for(const reason of reasons)ul.append(element("li",reason));
      block.append(ul);
      const caps=document.createElement("details");
      caps.append(element("summary","View the four already approved captions"));
      for(const [network,c] of Object.entries(video.posts||{})){
       if(!c||typeof c!=="object")continue;
       caps.append(element("h6",network+" · "+String(c.title||video.title)),
        element("p",String(c.body||"")));
      }
      block.append(caps);archive.append(block);
     }
     fragment.append(archive);
    }
    if(heldVideos.length){
     fragment.append(element("p",heldVideos.length+
      " other video version"+(heldVideos.length===1?" is":"s are")+
      " still in production or correction. No action is required."));
    }
    already.replaceChildren(fragment);
   }
   for(const item of Array.isArray(videos?.items)?videos.items:[]){
    if(!item.owner_action_available||item.status!=="needs_review"||
       !/^[0-9a-f]{64}$/.test(item.copy_bundle_sha256||"")||!item.private_preview_url)continue;
    const u=new URL(item.private_preview_url,location.origin);
    if(u.origin!==location.origin||!/^\/api\/crm\/media-preview\/[a-f0-9]{64}\.mp4$/.test(u.pathname))continue;
    prepared.push({type:"video",id:item.source_id,hash:item.copy_bundle_sha256,
     title:item.title,preview:u.pathname,posts:item.posts,ready:true,total:1,loaded:0,failed:false});
   }
   const pending=Array.isArray(posts?.batches)?posts.batches.filter(b=>b.status==="pending_owner_approval"):[];
   const checked=await Promise.all(pending.slice(0,12).map(async b=>{
    try{
     const x=await api("/api/crm/social-workspace?batch_review="+encodeURIComponent(b.id));
     if(x.status!=="pending_owner_approval"||x.approval_readiness!=="current"||
      x.batch_review?.batch_id!==b.id||!Array.isArray(x.batch_review?.items)||
      !x.batch_review.items.length||x.batch_review.items.length>10||
      !/^[a-f0-9]{64}$/.test(x.manifest_sha256))return null;
     return {type:"standard",id:b.id,hash:x.manifest_sha256,
      title:String(x.batch_review.items[0].concept||"Finished artwork"),
      items:x.batch_review.items,ready:true,total:x.batch_review.items.length,loaded:0,failed:false};
    }catch{return null;}
   }));
   for(const item of checked)if(item)prepared.push(item);
   if(seq!==generation)return;
   records=prepared.slice(0,maxItems);
   const fragment=document.createDocumentFragment();
   for(const rec of records)fragment.append(row(rec));
   list.replaceChildren(fragment);
   status.textContent=records.length?records.length+" fully prepared post"+
    (records.length===1?"":"s")+" shown for your review. Check the pictures, videos and captions before approving.":
    "No new post needs approval. Existing video content approvals are shown below; brand, rights and publishing orders still need completion.";
   if(prepared.length>maxItems)status.textContent+=" "+(prepared.length-maxItems)+" further posts can be reviewed after this batch.";
   if(pending.length>checked.filter(Boolean).length)
    status.textContent+=" "+(pending.length-checked.filter(Boolean).length)+" older or incomplete post batches remain held.";
   if(!videos)status.textContent+=" Video approvals could not be read; their status is unverified.";
   if(!posts)status.textContent+=" Ordinary post batches could not be read.";
   if(!release)status.textContent+=" Detailed video release checks are temporarily unavailable.";
   sync();
  }catch(e){
   if(seq!==generation)return;
   records=[];list.replaceChildren();
   status.textContent=(e instanceof Error?e.message:"Cannot verify the current post queue.")+" Nothing was approved.";
  }finally{if(seq===generation){loading=false;sync();}}
 }
 async function decide(){
  if(saving||loading)return;
  const selected=records.filter(r=>r.ready&&!r.failed&&r.loaded===r.total);
  if(!selected.length)return;
  saving=true;sync();
  let successful=0,held=0;
  for(const rec of selected){
   try{
    if(rec.type==="video"){
     const latest=await api("/api/crm/social-one-click-review");
     const current=(latest.items||[]).find(x=>x.source_id===rec.id);
     if(!current||!current.owner_action_available||current.status!=="needs_review"||
      current.copy_bundle_sha256!==rec.hash)throw Error("The video changed; held.");
     const saved=await send("/api/crm/social-one-click-review",{
      source_id:rec.id,copy_bundle_sha256:rec.hash,decision:"owner_approved",feedback:""
     });
     if(!saved.ok||saved.status!=="approved")throw Error("Video decision unconfirmed.");
    }else{
     const current=await api("/api/crm/social-workspace?batch_review="+encodeURIComponent(rec.id));
     if(current.status!=="pending_owner_approval"||current.approval_readiness!=="current"||
      current.manifest_sha256!==rec.hash)throw Error("The saved post changed; held.");
     const saved=await send("/api/crm/social-workspace",{action:"approve_batch",
      batch_id:rec.id,manifest_sha256:rec.hash});
     if(!saved.ok||saved.status!=="approved_pending_handoff")throw Error("Decision unconfirmed.");
    }
    successful++;
   }catch{held++;}
  }
  saving=false;
  status.textContent=successful+" post"+(successful===1?"":"s")+" authorised for publication. "+
   (held?held+" held for production recheck. ":"")+
   "No extra owner approval is required. The connected publisher must confirm actual scheduling and publication.";
  await load();
  document.dispatchEvent(new Event("ewm-social-updated"));
 }
 approve.addEventListener("click",()=>void decide());
 refresh.addEventListener("click",()=>void load());
 document.addEventListener("ewm-social-updated",()=>{if(!saving)void load();});
 void load();
}
