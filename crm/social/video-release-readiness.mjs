// Final owner-facing release preflight. Read-only: no scheduling, rights grants or publishing actions.
const area=document.getElementById("ewm-video-release-readiness");
if(area){
 const status=area.querySelector("#ewm-video-release-summary");
 const cards=area.querySelector("#ewm-video-release-cards");
 const refresh=area.querySelector("#ewm-video-release-refresh");
 const node=(tag,label)=>{const n=document.createElement(tag);if(label!==undefined)n.textContent=String(label);return n;};
 let loadSequence=0;
 const check=(value)=>value?"Confirmed":"Still required";
 const make=(item)=>{
  const card=node("article");card.className="social-card ewm-release-card";
  const heading=node("h4",item.title);card.append(heading);
  const line=node("p",
   "Private playable video: "+check(item.hosted)+
   " · Single owner decision for this video and its four captions: "+check(item.one_owner_decision_complete));
  card.append(line);
  const brand=node("p",item.brand_check==="must_correct_logo_before_release"?
   "Brand correction required: the earlier EW/orbit logo is not the approved EWM monogram.":
   item.brand_check==="verified_against_current_master"?
    "Brand check passed against the current approved mark.":
    "Brand check still needs comparison with the approved mark.");
  card.append(brand);
  const rights=node("p",item.rights_check==="cleared_with_independent_evidence"?
   "Rights evidence is independently recorded for this exact source.":
   "Rights review: "+(item.rights_reason||"source usage terms remain unverified."));
  card.append(rights);
  const details=node("details"),summary=node("summary","See the exact remaining work");
  details.append(summary);
  const steps=node("ul");
  for(const reason of item.blockers){const row=node("li",reason);steps.append(row);}
  details.append(steps);
  details.append(node("p",item.recommended_action));
  const evidence=node("p","Saved sources: "+item.original_provenance_file+"; "+item.qa_file+".");
  details.append(evidence);
  card.append(details);
  return card;
 };
 const render=async()=>{
  const sequence=++loadSequence;
  status.textContent="Checking saved decisions and verified media…";cards.replaceChildren();
  try{
   const response=await fetch("/api/crm/video-release-readiness",{
    credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}
   });
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Owner sign-in is required.");
   const data=await response.json();
   if(sequence!==loadSequence)return;
   if(!response.ok)throw Error(data.error||"The final checks could not be loaded.");
   status.textContent=data.verified_private_videos+" of "+data.count+
    " videos privately verified · "+data.owner_decisions_complete+
    " single owner decisions saved · "+data.held_for_release_checks+
    " still held on producer checks.";
   for(const item of data.items||[])cards.append(make(item));
   if(!data.items?.length)cards.append(node("p","No saved videos were verified for this release check."));
  }catch(error){
   if(sequence!==loadSequence)return;
   status.textContent=(error instanceof Error?error.message:"Release readiness is unavailable.")+
    " Nothing is assumed cleared or published.";
  }
 };
 refresh?.addEventListener("click",()=>void render());
 document.addEventListener("ewm-social-updated",()=>void render());
 void render();
}

