// Nontechnical, read-only work in progress. Actual approvals continue
// exclusively through the checked single-click post review below.
const root=document.getElementById("ewm-production-manager");
if(root){
 const status=root.querySelector("#ewm-production-manager-status");
 const counts=root.querySelector("#ewm-production-manager-counts");
 const details=root.querySelector("#ewm-production-manager-details");
 const refresh=root.querySelector("#ewm-production-manager-refresh");
 const node=(tag,value)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=String(value);return el;};
 const stageName={
  approved_release_checks:"Approved video — finishing release checks",
  post_package_needed:"Received artwork — completing post",
  package_validation_needed:"Complete post file — checking evidence",
  producer_correction:"Correcting a video",
  original_not_received:"Original file still needed",
  source_reconciliation_needed:"Matching an arrived original",
  owner_content_review:"Video needs content review",
  owner_schedule_review:"Finished post needs your approval",
  scheduling_pending:"Approved post — scheduling is next",
  provider_readback_pending:"Checking platform delivery"
 };
 async function load(){
  status.textContent="Checking which posts are being finished…";
  try{
   const r=await fetch("/api/crm/social-production-manager",{
    credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}
   });
   if(!r.ok||r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
    throw Error("Production task check unavailable.");
   const data=await r.json();
   if(data.status!=="production_queue_available"){
    status.textContent="The production manager is waiting for its first scheduled inventory.";
    counts.replaceChildren();details.replaceChildren();return;
   }
   const s=data.summary||{},tracked=Number(data.count)||0;
   status.textContent="Production is tracking "+tracked+" active work item"+(tracked===1?"":"s")+
    ". Historical file references are kept in the system, not repeated as new production jobs.";
   const summary=[
    ["Approved videos being finished",s.approved_video_finishing],
    ["Artwork posts being completed",s.received_artwork_to_finish],
    ["Corrections returned to production",s.owner_changes_returned_to_production],
    ["Schedules to verify",s.provider_results_to_verify],
    ["Finished posts ready for your approval",s.finished_batches_awaiting_owner],
    ["Videos needing content review",s.owner_video_content_to_review],
    ["Approved posts to schedule",s.approved_batches_awaiting_scheduling]
   ];
   counts.replaceChildren();
   for(const [title,value] of summary){
    const card=node("div");card.className="ewm-production-stat";
    card.append(node("strong",Number(value)||0),node("span",title));counts.append(card);
   }
   details.replaceChildren();
   const items=Array.isArray(data.items)?data.items:[];
   const urgent=items.filter(x=>x.priority<=1).slice(0,12);
   if(urgent.length){
    const heading=node("h4","What the production team is finishing first");
    details.append(heading);
    const list=node("ul");
    for(const item of urgent){
     const entry=node("li");
     entry.append(node("strong",item.title+" — "+(stageName[item.stage]||"Production check")));
     entry.append(node("p",item.next_action));
     if(Array.isArray(item.blockers)&&item.blockers.length){
      const notes=node("details");notes.append(node("summary","Why this is not ready yet"));
      const reasons=node("ul");
      for(const value of item.blockers)reasons.append(node("li",value));
      notes.append(reasons);entry.append(notes);
     }
     list.append(entry);
    }
    details.append(list);
   }else{
    details.append(node("p","There are no urgent production tasks in the current queue. Final post approval and platform delivery are checked separately."));
   }
   if(data.partial_list)details.append(node("p","This is the first 150 current production tasks; the remaining inventory is not assumed complete."));
  }catch{
   status.textContent="The production queue could not be checked. This does not mean everything is finished.";
   counts.replaceChildren();details.replaceChildren();
  }
 }
 refresh?.addEventListener("click",()=>void load());
 document.addEventListener("ewm-social-updated",()=>void load());
 void load();
}
