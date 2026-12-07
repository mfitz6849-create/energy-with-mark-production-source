// Owner-readable, private review for the exact produced video.
// Caption-linked sources use the single combined approval in Social Review.
const root=document.getElementById("ewm-video-content-review");
if(root){
 const info=document.getElementById("ewm-video-content-status");
 const holder=document.getElementById("ewm-video-content-list");
 const refreshButton=document.getElementById("ewm-video-content-refresh");
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
 let loadSequence=0;
 const get=async(options={})=>{
  const response=await fetch("/api/crm/video-content-review",{
   credentials:"same-origin",cache:"no-store",
   headers:{accept:"application/json",...(options.headers||{})},...options});
  if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
   throw Error("Sign in to the owner workspace to review your videos.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||"The video review could not be loaded.");
  return data;
 };
 const submission=async(video,decision,feedback)=>{
  const verb=decision==="content_approved"?"Approve this exact video content? This will NOT approve or publish a post.":"Save this change request?";
  if(!window.confirm(verb))return;
  try{
   info.textContent="Saving your video decision…";
   await get({method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({source_id:video.source_id,source_sha256:video.sha256,decision,feedback})});
   await load();
   document.dispatchEvent(new Event("ewm-social-updated"));
  }catch(error){info.textContent=error instanceof Error?error.message:"Video decision could not be saved.";}
 };
 const videoCard=(video)=>{
  const card=node("article");card.className="social-card";
  card.append(node("h4",video.title),node("p","Video ID: "+video.source_id));
  const state=video.content_review?.decision;
  if(state)card.append(node("p",state==="content_approved"?
   "You approved this exact video content. Social post copy and publishing are still on hold.":
   "Changes requested. This exact video is not approved."));
  if(video.visual_hold){card.append(node("p","An earlier version needs correction. It cannot be approved."));return card;}
  if(!video.hosted){
   card.append(node("p","The finished video is saved in the Studio Library but is not yet available to play here."));
   const link=node("a","See finished video transfer");link.href="#studio-production-inbox";card.append(link);
   return card;
  }
  if(video.combined_owner_review){
   card.append(node("p","Status: Hosted and playable privately. The finished video and its four captions use one combined Social Review decision; separate video-only approval is disabled."));
   const link=node("a","Review the video and captions together");link.href="#ewm-one-click-review";card.append(link);
   return card;
  }
  const player=node("video");
  player.controls=true;player.playsInline=true;player.preload="metadata";
  player.src=video.private_preview_url;
  player.setAttribute("aria-label","Review "+video.title);
  player.style.width="100%";player.style.maxWidth="300px";player.style.aspectRatio="9/16";
  card.append(player);
  card.append(node("p","Status: Hosted and playable privately; video review has not changed schedule or publication."));
  const note=node("p","Watch with sound. Check spelling, visual layout, claims, logo and end screen. This preview is private.");
  card.append(note);
  const box=node("label");const check=node("input");check.type="checkbox";
  box.append(check,document.createTextNode(" I watched this exact video and checked its content."));
  card.append(box);
  const actions=node("div");actions.className="social-review-links";
  const approve=node("button","Approve video content");approve.type="button";approve.disabled=true;
  check.addEventListener("change",()=>{approve.disabled=!check.checked;});
  approve.addEventListener("click",()=>submission(video,"content_approved",""));
  const request=node("button","Request changes");request.type="button";
  const notes=node("textarea");notes.rows=2;notes.maxLength=1200;notes.placeholder="What needs changing?";notes.setAttribute("aria-label","Requested changes for "+video.title);
  request.addEventListener("click",()=>{
   if(notes.value.trim().length<5){notes.focus();info.textContent="Please describe the change needed.";return;}
   submission(video,"changes_requested",notes.value.trim());
  });
  actions.append(approve,request);
  card.append(actions,notes);
  return card;
 };
 async function load(){
  const sequence=++loadSequence;
  info.textContent="Checking your finished videos…";
  holder.replaceChildren();
  try{
   const data=await get();
   if(sequence!==loadSequence)return;
   const all=Array.isArray(data.items)?data.items:[];
   const hosted=all.filter(x=>x.hosted&&!x.visual_hold);
   if(all.some(x=>x.combined_owner_review&&x.hosted)){
    const advanced=document.getElementById("social-advanced");
    const individual=document.getElementById("ewm-individual-review");
    if(advanced)advanced.open=true;
    if(individual)individual.open=true;
   }
   if(!data.configured)info.textContent="Private video storage is not connected. The original videos remain saved in the Studio Library; nothing is lost.";
   else if(!hosted.length)info.textContent=all.length+
    " finished video records found, but none can yet be played for approval in this screen. See Artwork and video production to transfer verified finished MP4 files.";
   else info.textContent=hosted.length+" video"+(hosted.length===1?" is":"s are")+
    " available for private content review. Approval here does not schedule or publish.";
   const hostedItems=all.filter(x=>x.hosted&&!x.visual_hold);
   const waitingItems=all.filter(x=>!x.hosted&&!x.visual_hold);
   const heldItems=all.filter(x=>x.visual_hold);
   for(const video of hostedItems)holder.append(videoCard(video));
   for(const video of waitingItems.slice(0,4))holder.append(videoCard(video));
   const older=[...waitingItems.slice(4),...heldItems];
   if(older.length){
    const details=node("details"),summary=node("summary","Show "+older.length+" older or unavailable video records");
    details.append(summary);
    for(const video of older)details.append(videoCard(video));
    holder.append(details);
   }
   if(!all.length)holder.append(node("p","No current video sources found. Nothing to approve."));
  }catch(error){if(sequence!==loadSequence)return;info.textContent=error instanceof Error?error.message:"Could not check the videos.";}
 }
 refreshButton?.addEventListener("click",()=>void load());
 document.addEventListener("ewm-social-updated",()=>void load());
 void load();
}
