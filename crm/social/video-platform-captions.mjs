// Saved platform captions for exact privately stored videos.
// Caption-linked sources use a single combined decision in Social Review.
const root=document.getElementById("ewm-platform-copy-review");
if(root){
 const status=document.getElementById("ewm-platform-copy-status");
 const list=document.getElementById("ewm-platform-copy-list");
 const refresh=document.getElementById("ewm-platform-copy-refresh");
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
 const endpoint="/api/crm/video-platform-captions";
 async function fetchReview(options={}){
  const response=await fetch(endpoint,{credentials:"same-origin",cache:"no-store",
   headers:{accept:"application/json",...(options.headers||{})},...options});
  if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
   throw Error("Please sign in to the owner business system.");
  const data=await response.json().catch(()=>({error:"The caption review response was incomplete."}));
  if(!response.ok)throw Error(data.error||"The caption review is unavailable.");
  return data;
 }
 const save=async(item,decision,feedback)=>{
  const wording=decision==="copy_approved"?"Approve the four caption texts for this exact video? This will NOT schedule or publish them.":"Save these requested changes? Publishing remains on hold.";
  if(!window.confirm(wording))return;
  status.textContent="Saving your caption review…";
  try{
   await fetchReview({method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
    source_id:item.source_id,copy_bundle_sha256:item.copy_bundle_sha256,decision,feedback
   })});
   await load();
   document.dispatchEvent(new Event("ewm-social-updated"));
  }catch(e){status.textContent=e instanceof Error?e.message:"Unable to save caption decision.";}
 };
 const makeCard=item=>{
  const card=el("article");card.className="social-card ewm-caption-card";
  card.append(el("h4",item.title),el("p","Video ID: "+item.source_id));
  if(item.combined_owner_review){
   card.append(el("p","Status: The saved captions are linked to the single video-and-caption owner review."));
   const link=el("a","Open the combined video and caption review");link.href="#ewm-one-click-review";
   card.append(el("p","Separate caption approval is disabled so this exact post receives one owner decision."),link);
   return card;
  }
  const note=el("p","Four captions: Facebook, Instagram, TikTok and YouTube Shorts. Draft copy only. Media rights, brand checks and publishing are still held.");
  card.append(note);
  const state=item.copy_review?.decision;
  if(state==="copy_approved")card.append(el("p","Four captions approved for this exact video. Publication and media-rights clearance remain pending."));
  else if(state==="changes_requested"){
   card.append(el("p","Changes requested. The caption set must be revised before it can be approved."));
   if(item.copy_review.feedback)card.append(el("p","Your request: "+item.copy_review.feedback));
  }
  if(!item.hosted||!item.video_content_approved){
   card.append(el("p",item.hosted?
    "The exact video-content approval has not been confirmed. Return to Review finished videos first.":
    "This video is not privately hosted. The caption review is unavailable until its file is verified."));
   return card;
  }
  const player=el("video");player.controls=true;player.playsInline=true;player.preload="metadata";
  player.src=item.private_preview_url;player.style.width="100%";player.style.maxWidth="250px";player.style.aspectRatio="9/16";
  player.setAttribute("aria-label","Watch exact approved video: "+item.title);card.append(player);
  for(const [platform,label] of [["facebook","Facebook"],["instagram","Instagram"],["tiktok","TikTok"],["youtube","YouTube Shorts"]]){
   const p=item.posts?.[platform];if(!p)continue;
   const d=el("details"),heading=el("summary",label+" — read draft caption");
   const title=el("p","Title: "+p.title);
   const body=el("p",p.body);
   body.style.whiteSpace="pre-wrap";
   d.append(heading,title,body);
   if(platform==="youtube")d.append(el("p","YouTube audience setting: not made for kids (to be verified at final release)."));
   card.append(d);
  }
  card.append(el("p","Illustrative material: "+item.illustration_notice));
  card.append(el("p","Original saved copy: "+item.source_caption_file));
  const terms=el("label"),check=el("input");
  check.type="checkbox";check.disabled=state==="copy_approved"||state==="changes_requested";
  terms.append(check,document.createTextNode(" I have reviewed all four platform captions for this video."));
  card.append(terms);
  const approve=el("button","Approve four captions");approve.type="button";approve.disabled=true;
  check.addEventListener("change",()=>{approve.disabled=!check.checked;});
  approve.addEventListener("click",()=>save(item,"copy_approved",""));
  const change=el("button","Request changes");change.type="button";
  const feedback=el("textarea");feedback.rows=2;feedback.maxLength=800;feedback.placeholder="What should change in the captions?";
  feedback.setAttribute("aria-label","Caption changes for "+item.title);
  change.addEventListener("click",()=>{
   if(feedback.value.trim().length<5){feedback.focus();status.textContent="Describe what should change.";return;}
   save(item,"changes_requested",feedback.value.trim());
  });
  const buttons=el("div");buttons.className="social-review-links";
  if(state!=="copy_approved"&&state!=="changes_requested")buttons.append(approve);
  buttons.append(change);card.append(buttons,feedback);
  return card;
 };
 async function load(){
  status.textContent="Checking the saved video captions…";list.replaceChildren();
  try{
   const data=await fetchReview();
   const items=Array.isArray(data.bundles)?data.bundles:[];
   const ready=items.filter(v=>v.ready_for_copy_review&&!v.combined_owner_review);
   const combined=items.filter(v=>v.combined_owner_review);
   const done=ready.filter(v=>v.copy_review?.decision==="copy_approved").length;
   status.textContent=items.length+" saved four-platform draft sets · "+ready.length+
    " separate caption reviews available · "+combined.length+
    " use the single combined review. No post is scheduled or published.";
   for(const item of items)list.append(makeCard(item));
  }catch(e){status.textContent=e instanceof Error?e.message:"The caption drafts could not be loaded.";}
 }
 refresh?.addEventListener("click",()=>void load());
 void load();
}
