// The one-job approval screen for complete images AND videos.
// All producer creative QA is upstream; this screen displays the exact,
// protected media and immutable platform captions for one owner decision.
// Never approves automatically or claims a provider has scheduled/published.
const HEX=/^[a-f0-9]{64}$/;
const PLATFORMS={facebook:"Facebook",instagram:"Instagram",tiktok:"TikTok",youtube:"YouTube Shorts"};
const el=(tag,text,cls)=>{
 const n=document.createElement(tag);
 if(text!==undefined)n.textContent=String(text);
 if(cls)n.className=cls;
 return n;
};
const button=(text,handler,cls="primary")=>{
 const n=el("button",text,cls);n.type="button";n.addEventListener("click",handler);return n;
};
export function protectedSocialPreview(item){
 if(!item||!HEX.test(String(item.asset_sha256||"")))return null;
 try{
  const u=new URL(String(item.asset_url||""));
  if(u.protocol!=="https:"||u.hostname!=="energywithmark.com.au"||
    u.username||u.password||u.port||u.search||u.hash)return null;
  const digest=item.asset_sha256;
  if(item.media_type==="image"){
   const m=/^\/api\/social-post-media\/([a-f0-9]{64})\.(png|jpg)$/.exec(u.pathname);
   return m&&m[1]===digest?"/api/crm/artwork-preview/"+digest+"."+m[2]:null;
  }
  if(item.media_type==="video"&&u.pathname==="/api/social-video-media/"+digest+".mp4")
   return "/api/crm/media-preview/"+digest+".mp4";
 }catch{}
 return null;
}
export function renderFinishedSocialBatch(batch,ui){
 const {details,actions,title,instructions,request,feedback,complete}=ui;
 title.textContent="Review finished post: "+batch.title;
 instructions.textContent="Review the finished picture or video and the exact captions. Approve this post once for its listed platforms, or request a correction.";
 const heading=el("h2","One finished post · "+batch.items.length+" platform"+(batch.items.length===1?"":"s"));
 details.append(heading);
 const media=el("section",undefined,"job-finished-media");
 const previews=new Set();
 const buttons=el("div",undefined,"job-finished-actions");
 const facebookLinkCampaign=batch.items.find(item=>item.platform==="facebook"&&
  item.facebook_link_campaign?.requested===true);
 const approval=button(facebookLinkCampaign?
  "Approve this post and request one Facebook link slot":
  "Approve this exact post for publishing",()=>void decide("approve_batch",approval));
 if(facebookLinkCampaign){
  const note=el("p","This Facebook caption includes a website link. "+
   "Meta may limit this Page to two link posts per month. "+
   "Approval requests one slot; the publisher must check the live monthly allowance "+
   "before scheduling. No extra posting or fee is authorised.","job-evidence");
  details.append(note);
 }
 approval.disabled=true;
 const result=el("p","Opening the saved original media…","job-evidence");
 result.setAttribute("role","status");
 let remaining=0,failed=false,busy=false;
 const sync=()=>{
  approval.disabled=busy||failed||remaining!==0;
  result.textContent=failed?
   "The original picture or video could not be opened. Approval is held; request a correction.":
   remaining>0?"Opening the saved original media…":
   "Original media and all captions are ready for your decision. Nothing has been published.";
 };
 for(const item of batch.items){
  const url=protectedSocialPreview(item);
  if(!url){failed=true;continue;}
  if(previews.has(url))continue;
  previews.add(url);remaining++;
  const node=el(item.media_type==="video"?"video":"img");
  node.className="job-finished-preview";
  if(item.media_type==="video"){
   node.controls=true;node.preload="metadata";node.playsInline=true;
   node.setAttribute("aria-label",item.alt_text||"Finished Energy With Mark video");
  }else{
   node.alt=item.alt_text||"Finished Energy With Mark artwork";
   node.loading="eager";
  }
  node.addEventListener(item.media_type==="video"?"loadedmetadata":"load",()=>{
   remaining--;sync();
  },{once:true});
  node.addEventListener("error",()=>{failed=true;sync();},{once:true});
  node.src=url;media.append(node);
 }
 if(!previews.size)failed=true;
 details.append(media);
 for(const item of batch.items){
  const part=el("section",undefined,"job-finished-platform");
  part.append(el("h3",(PLATFORMS[item.platform]||item.platform)+" · "+String(item.account_label||"Business account")));
  if(item.title)part.append(el("strong",item.title));
  part.append(el("p",item.body||"Caption missing"));
  if(Array.isArray(item.hashtags)&&item.hashtags.length)part.append(el("p",item.hashtags.join(" ")));
  const at=Date.parse(item.publish_at);
  part.append(el("p",Number.isFinite(at)?
   "Proposed posting time: "+new Date(at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}):
   "No verified proposed posting time","help"));
  details.append(part);
 }
 details.append(el("p","This decision authorises the saved media and captions. Actual scheduling and publication still require a separate provider receipt.","help"),result);
 async function decide(kind,control,note=""){
  if(busy||(kind==="approve_batch"&&(failed||remaining!==0)))return;
  busy=true;sync();control.disabled=true;feedback("Saving your decision against this exact finished post…");
  try{
   const exact=await request("/api/crm/social-workspace?batch_review="+encodeURIComponent(batch.id));
   if(exact.status!=="pending_owner_approval"||exact.approval_readiness!=="current"||
     exact.manifest_sha256!==batch.manifest_sha256||exact.batch_review?.batch_id!==batch.id)
    throw Error("This post changed or is no longer ready. Refresh Today before making a decision.");
   const body=kind==="approve_batch"?
    {action:"approve_batch",batch_id:batch.id,manifest_sha256:batch.manifest_sha256}:
    {action:"request_batch_changes",batch_id:batch.id,manifest_sha256:batch.manifest_sha256,feedback:note};
   const saved=await request("/api/crm/social-workspace",{
    method:"POST",body:JSON.stringify(body)});
   if(kind==="approve_batch"){
    if(saved.status!=="approved_pending_handoff"||saved.manifest_sha256!==batch.manifest_sha256)
     throw Error("Approval was not confirmed. Do not repeat it without a new readback.");
    const final=await request("/api/crm/social-workspace?work_order="+encodeURIComponent(batch.id));
    if(final.status!=="approved_pending_handoff"||final.manifest_sha256!==batch.manifest_sha256)
     throw Error("Approval was accepted but the saved record could not be confirmed. Refresh Today.");
    complete("Your single approval is saved for the exact post. Publishing still requires a confirmed provider result.");
   }else{
    if(saved.status!=="held"||saved.review_outcome!=="changes_requested")
     throw Error("The correction request could not be confirmed.");
    const queue=await request("/api/crm/social-workspace?pending_review=1");
    if(queue.batches?.some(x=>x.id===batch.id))
     throw Error("The correction was saved, but this post still appears in the approval list. Refresh before acting again.");
    complete("Your changes were saved against this exact post. It has been returned to production; nothing was published.");
   }
  }catch(e){busy=false;sync();feedback(e instanceof Error?e.message:"Could not verify the decision. No publication is assumed.",true);}
 }
 actions.append(approval);
 const change=el("details",undefined,"job-change");
 change.append(el("summary","Need something changed?"));
 const note=el("textarea");note.className="field";note.rows=3;note.maxLength=800;
 note.placeholder="Describe the correction the production team should make.";
 const send=button("Request these changes",()=>{
  if(note.value.trim().length<10){
   feedback("Describe the changes you need in at least 10 characters.",true);note.focus();return;
  }
  void decide("request_batch_changes",send,note.value.trim());
 },"secondary");
 change.append(note,send);
 actions.append(change);
 sync();
 feedback("One finished post is open for your decision. Nothing has been approved or published.");
}
