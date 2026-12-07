// Everyday Social Media status: one authoritative owner decision queue.
// This is read-only and never approves, schedules, publishes or infers rights.
import {loadReadySocialApprovals} from "../shared/ready-social-approvals.mjs";
const area=document.getElementById("ewm-social-overview");
if(area){
 const summary=document.getElementById("ewm-social-overview-summary");
 const action=document.getElementById("ewm-social-overview-action");
 const details=document.getElementById("ewm-social-overview-details");
 const refresh=document.getElementById("ewm-social-overview-refresh");
 let loading=false;
 async function load(){
  if(loading)return;
  loading=true;
  summary.textContent="Checking your posts…";action.replaceChildren();
  try{
   const response=await fetch("/api/crm/social-one-click-review",{
    credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}
   });
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Sign in to check your social posts.");
   const data=await response.json().catch(()=>({}));
   if(!response.ok||!Array.isArray(data.items))
    throw Error(data.error||"Could not check your finished posts.");
   const videoNeeds=data.items.filter(x=>x.owner_action_available).length;
   const approved=data.items.filter(x=>x.status==="approved").length;
   const producer=data.items.filter(x=>!x.owner_action_available&&x.status!=="approved").length;
   const hostedHeld=data.items.filter(x=>x.hosted&&x.status==="held_for_production_checks");
   // Today's exact queue is the same guarded source as Review and Work.
   // Previously this home panel only read the broad creative catalogue,
   // which hid the distinction between pending and newly approved batches.
   const read=async url=>{
    const r=await fetch(url,{credentials:"same-origin",cache:"no-store",
     headers:{accept:"application/json"}});
    if(!r.ok||r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
     throw Error("The current Social approval records could not be checked.");
    return r.json();
   };
   let standardReady=null,standardHeld=0,approvedNoReceipt=null;
   try{
    const exact=await loadReadySocialApprovals(read);
    standardReady=exact.batches.length;
    standardHeld=exact.held.length;
   }catch{}
   try{
    const ledger=await read("/api/crm/social-workspace");
    if(!Array.isArray(ledger.batches))throw Error("Approved batch ledger unavailable.");
    approvedNoReceipt=ledger.batches.filter(b=>
     ["approved_pending_handoff","handoff_pending","reported_unverified"].includes(b.status)&&
     Number(b.reported_receipt_count||0)===0).length;
   }catch{}
   const needs=videoNeeds+(standardReady??0);
   const heldText=standardHeld?
    " · "+standardHeld+" saved image post"+(standardHeld===1?" needs":"s need")+" a safe check":"";
   const approvedText=approvedNoReceipt===null?
    " · approved post receipt status not verified":
    " · "+approvedNoReceipt+" approved post batch"+(approvedNoReceipt===1?" has":"es have")+
    " no CRM provider receipt yet";
   details.textContent=approved+" video and caption approvals saved · "+producer+
    " video records with production · "+
    (standardReady===null?"image-post approval status not verified":
     standardReady+" image or standard post batch"+(standardReady===1?"":"es")+" ready for review")+
    heldText+approvedText+
    ". A saved approval is not a scheduled or published post.";
   const link=document.createElement("a");
   link.className="ewm-social-overview-link";link.href="#view=review";
   if(needs){
    summary.textContent=needs+" finished post"+(needs===1?" needs":"s need")+" your decision.";
    link.textContent="Review and approve";
   }else if(standardHeld){
    summary.textContent=standardHeld+" saved post"+(standardHeld===1?" needs":"s need")+
     " a system check before approval. Nothing was published.";
    link.textContent="See saved post";
   }else if(approvedNoReceipt>0){
    summary.textContent=approvedNoReceipt+" approved post batch"+
     (approvedNoReceipt===1?" is":"es are")+
     " awaiting scheduling or provider confirmation. No new approval is needed.";
    link.href="#view=approved";
    link.textContent="See approved posts";
   }else if(hostedHeld.length){
    const first=hostedHeld[0];
    summary.textContent=hostedHeld.length===1?
     first.source_id+" — "+first.title+" is held until producer checks clear.":
     hostedHeld.length+" hosted videos are held until producer checks clear.";
    link.textContent="Review held video";
   }else{
    summary.textContent=standardReady===null||approvedNoReceipt===null?
     "Social approval or scheduling status could not be fully checked. No approval is assumed.":
     "Nothing needs your approval right now. Scheduled and published results are verified separately.";
    link.textContent="See post status";
   }
   action.append(link);
  }catch(error){
   summary.textContent="Post status is unavailable. Nothing is assumed approved.";
   details.textContent=error instanceof Error?error.message:"Please check again.";
   const link=document.createElement("a");link.href="#view=review";
   link.textContent="Open finished posts";link.className="ewm-social-overview-link";
   action.append(link);
  }finally{
   loading=false;
  }
 }
 refresh?.addEventListener("click",()=>void load());
 document.addEventListener("ewm-social-updated",()=>void load());
 document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible")void load();
 });
 window.addEventListener("focus",()=>void load());
 window.setInterval(()=>{
  if(document.visibilityState==="visible")void load();
 },120000);
 void load();
}
