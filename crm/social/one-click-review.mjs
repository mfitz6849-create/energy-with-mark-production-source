// One simple review per finished video. No extra confirmations or duplicate decisions.
const root=document.getElementById("ewm-one-click-review");
if(root){
 const status=document.getElementById("ewm-one-click-status");
 const list=document.getElementById("ewm-one-click-list");
 const refresh=document.getElementById("ewm-one-click-refresh");
 const make=(tag,value)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=String(value);return node;};
 const endpoint="/api/crm/social-one-click-review";
 let saving=false,loadSequence=0;
 async function request(options={}){
  const response=await fetch(endpoint,{credentials:"same-origin",cache:"no-store",
   headers:{"accept":"application/json",...(options.headers||{})},...options});
  if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
   throw Error("Please sign in to Energy With Mark.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||"Your review could not be saved.");
  return data;
 }
 async function submit(item,decision,feedback,button){
  if(saving)return;
  saving=true;button.disabled=true;status.textContent="Saving your decision…";
  try{
   const data=await request({method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({source_id:item.source_id,copy_bundle_sha256:item.copy_bundle_sha256,decision,feedback})});
   if(!data.ok)throw Error("The decision was not confirmed.");
   await load();
   document.dispatchEvent(new Event("ewm-social-updated"));
  }catch(error){status.textContent=error instanceof Error?error.message:"Please try again.";button.disabled=false;}
  finally{saving=false;}
 }
 function addChangeRequest(item,article){
  const options=make("div");options.className="ewm-one-actions";
  const change=make("button","Request changes");change.type="button";change.className="ewm-one-change";
  const changePanel=make("div");changePanel.className="ewm-one-change-panel";changePanel.hidden=true;
  const note=make("textarea");note.rows=2;note.maxLength=800;
  note.placeholder="Tell us what to change. For example: make the words bigger.";
  note.setAttribute("aria-label","What to change for "+item.title);
  const send=make("button","Send change request");send.type="button";
  send.addEventListener("click",()=>{
   const value=note.value.trim();if(value.length<5){note.focus();status.textContent="Please describe the change needed.";return;}
   void submit(item,"changes_requested",value,send);
  });
  change.addEventListener("click",()=>{changePanel.hidden=!changePanel.hidden;if(!changePanel.hidden)note.focus();});
  changePanel.append(note,send);options.append(change);article.append(options,changePanel);
 }
 function renderCard(item){
  const article=make("article");article.className="ewm-one-post";
  const head=make("div");head.className="ewm-one-post-head";article.append(head);
  head.append(make("h4",item.title));
  const identity=make("p","Video ID: "+item.source_id+(item.original_video_id?" · Corrected from "+item.original_video_id:""));identity.className="ewm-one-status";head.append(identity);
  let text="";
  if(item.status==="needs_logo_correction")text="This item is being prepared or corrected — no action needed from you.";
  else if(item.status==="approved")text="Approved — no need to approve this again.";
  else if(item.status==="changes_requested")text="Changes requested — production needs to revise this version.";
  else if(item.status==="waiting_for_video")text="Waiting for the finished video — no action needed.";
  else if(item.status==="held_for_production_checks")text="Held — release checks are not complete, so one-click approval is not available yet.";
  else text="Ready for your review.";
  const progress=make("p","Status: "+text);progress.className="ewm-one-status";head.append(progress);
  if(item.content_check_status)article.append(make("p","Content check: "+item.content_check_status));
  if(item.caption_check_status)article.append(make("p","Caption check: "+item.caption_check_status));
  if(item.production_hold_reasons?.length){
   const holds=make("ul");holds.className="ewm-one-holds";
   for(const reason of item.production_hold_reasons)holds.append(make("li",reason));
   article.append(holds);
  }
  if(item.auto_transfer_verified){
   const received=make("p","Original video received automatically and verified privately.");
   received.className="ewm-one-status";head.append(received);
  }
  if(item.hosted&&item.private_preview_url){
   const video=make("video");video.controls=true;video.playsInline=true;video.preload="metadata";
   video.src=item.private_preview_url;video.setAttribute("aria-label",item.title+" finished video");
   video.className="ewm-one-preview";article.append(video);
  }
  const info=make("p","Facebook · Instagram · TikTok · YouTube Shorts");
  info.className="ewm-one-platforms";article.append(info);
  const copies=make("details"),label=make("summary","Four platform captions");
  copies.open=true;
  copies.append(label);
  for(const [key,name] of [["facebook","Facebook"],["instagram","Instagram"],["tiktok","TikTok"],["youtube","YouTube Shorts"]]){
   const post=item.posts?.[key];if(!post)continue;
   const part=make("section");part.className="ewm-one-caption";
   part.append(make("h5",name));
   if(key==="youtube")part.append(make("p",post.title));
   const content=make("p",post.body);content.style.whiteSpace="pre-wrap";part.append(content);
   copies.append(part);
  }
  article.append(copies);
  if(item.owner_action_available){
   const options=make("div");options.className="ewm-one-actions";
   const approve=make("button","Approve to publish");approve.type="button";approve.className="ewm-one-approve";
   approve.setAttribute("aria-label","Approve to publish this video and four captions for "+item.title);
   approve.addEventListener("click",()=>void submit(item,"owner_approved","",approve));
   options.append(approve);article.append(options);
   addChangeRequest(item,article);
  }else if(item.status==="held_for_production_checks"&&item.hosted&&item.review?.state==="needs_review"){
   const options=make("div");options.className="ewm-one-actions";
   const approve=make("button","Approve to publish");approve.type="button";approve.className="ewm-one-approve";
   approve.disabled=true;approve.setAttribute("aria-label","Approve to publish is unavailable until the listed release checks are complete");
   options.append(approve);article.append(options);
   article.append(make("p","One owner approval will cover this exact video and all four captions. The action becomes available after the source-rights and native-platform checks are verified."));
   addChangeRequest(item,article);
  }else if(item.status==="approved"){
   article.append(make("p","Your approval is saved. The system is handling the remaining media checks. Nothing has been scheduled."));
  }else if(item.status==="needs_logo_correction"){
   article.append(make("p","The production process must replace the old logo and prepare the corrected version. You will only review that new finished version."));
  }else if(item.status==="changes_requested"){
   if(item.review?.feedback)article.append(make("p","Your feedback: "+item.review.feedback));
  }
  const fine=make("p","Your single owner action approves this exact video and its four captions for publishing. The system handles provider delivery and reports the actual result; no separate caption, logo, format or schedule approval is required.");
  fine.className="ewm-one-fine";article.append(fine);
  return article;
 }
 async function load(){
  const seq=++loadSequence;
  status.textContent="Checking finished posts…";
  try{
   const data=await request();
   if(seq!==loadSequence)return;
   const next=document.createDocumentFragment();
   const items=Array.isArray(data.items)?data.items:[];
   const waiting=items.filter(x=>x.owner_action_available);
   const approved=items.filter(x=>x.status==="approved");
   const production=items.filter(x=>!x.owner_action_available&&x.status!=="approved");
   const hostedHeld=production.filter(x=>x.hosted&&x.status==="held_for_production_checks");
   const otherProduction=production.filter(x=>!hostedHeld.includes(x));
   if(hostedHeld.length){
    const advanced=document.getElementById("social-advanced");
    const individual=document.getElementById("ewm-individual-review");
    if(advanced)advanced.open=true;
    if(individual)individual.open=true;
   }
   if(waiting.length){
    status.textContent=waiting.length+" finished post"+(waiting.length===1?" needs":"s need")+" your decision. One click each."+
     (hostedHeld.length?" "+hostedHeld.length+" hosted video"+(hostedHeld.length===1?" is":"s are")+" held on release checks.":"");
    for(const item of waiting)next.append(renderCard(item));
   }else if(hostedHeld.length){
    status.textContent=hostedHeld.length+" hosted video"+(hostedHeld.length===1?" is":"s are")+
     " ready to watch; the single approval action waits for the listed release checks.";
    next.append(make("p","The video ID, preview and exact saved captions are shown below. No post will be scheduled or published while a check is held."));
   }else{
    status.textContent="No finished video needs your approval in this section. Image and graphic posts appear below.";
    const note=make("p","This section covers finished videos. Check the artwork section below for photo or graphic approvals.");
    note.className="ewm-one-done";next.append(note);
   }
   if(approved.length){
    const completed=make("details");completed.className="ewm-one-archive";
    completed.append(make("summary",approved.length+" already approved — view if needed"));
    const summary=make("ul");
    for(const item of approved)summary.append(make("li",item.title+" — approved, no further decision needed."+
     (item.auto_transfer_verified?" Original file arrived automatically.":"")));
    completed.append(summary);next.append(completed);
   }
   if(hostedHeld.length){
    const held=make("details");held.className="ewm-one-archive";held.open=true;
    held.append(make("summary",hostedHeld.length+" hosted video"+(hostedHeld.length===1?" held":"s held")+" before owner approval"));
    for(const item of hostedHeld)held.append(renderCard(item));
    next.append(held);
   }
   if(otherProduction.length){
    const held=make("details");held.className="ewm-one-archive";
    held.append(make("summary",otherProduction.length+" other post"+(otherProduction.length===1?" being":"s being")+" prepared or corrected — no action needed"));
    const details=make("ul");
    for(const item of otherProduction){
     let reason=item.status==="needs_logo_correction"?"Logo correction being handled by production.":
      item.status==="waiting_for_video"?"Waiting for the verified video file.":
      item.status==="changes_requested"?"Changes requested; a corrected version is needed.":
      "The production process is checking this post.";
     details.append(make("li","Video ID "+item.source_id+" · "+item.title+" — "+reason+
      (item.auto_transfer_verified?" Original file was received automatically.":"")));
    }
    held.append(details);next.append(held);
   }
   if(data.transfer_check_status==="available"&&data.unmatched_verified_video_receipts>0)
    next.append(make("p",data.unmatched_verified_video_receipts+
     " received video file"+(data.unmatched_verified_video_receipts===1?" is":"s are")+
     " stored privately but not yet linked to a finished post and captions. No approval is needed until prepared."));
   if(!items.length)next.replaceChildren(make("p","No finished videos are waiting here. Check the image and graphic posts below."));
   list.replaceChildren(next);
  }catch(error){
   if(seq!==loadSequence)return;
   status.textContent=error instanceof Error?error.message:"Posts could not be checked. No approval was changed.";
   list.replaceChildren(make("p","No content is assumed approved until the current records are available."));
  }
 }
 refresh?.addEventListener("click",()=>void load());
 document.addEventListener("ewm-social-updated",()=>void load());
 void load();
}

