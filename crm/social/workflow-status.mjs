// Read-only single journey. Do not merge incompatible post/media counts or
// treat an owner-reported receipt as independently published by a platform.
const root=document.getElementById("ewm-social-flow");
if(root){
 const host=document.getElementById("ewm-social-flow-steps");
 const note=document.getElementById("ewm-social-flow-note");
 let seq=0;
 const whole=n=>Number.isFinite(Number(n))?Math.max(0,Math.trunc(Number(n))):0;
 const box=(title,value,detail)=>{
  const card=document.createElement("div");card.className="ewm-social-flow-step";
  const h=document.createElement("h4");h.textContent=title;
  const count=document.createElement("strong");count.textContent=value;
  const p=document.createElement("p");p.textContent=detail;
  card.append(h,count,p);return card;
 };
 const get=async url=>{
  const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(!r.ok||r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
   throw Error("Owner readback unavailable");
  return r.json();
 };
 async function refresh(){
  const stamp=++seq;
  const urls=[
   "/api/crm/internal-transfer-status",
   "/api/crm/social-one-click-review",
   "/api/crm/social-workspace",
   "/api/crm/social-publishing-results",
   "/api/crm/social-lifecycle"
  ];
  const r=await Promise.allSettled(urls.map(get));
  if(stamp!==seq)return;
  const [transfer,video,posts,published,lifecycle]=r.map(x=>x.status==="fulfilled"?x.value:null);
  const originals=transfer?.status==="readback_available"?
   whole(transfer.social_artwork_verified_private)+whole(transfer.social_videos_verified_private):null;
  const videoQueue=Array.isArray(video?.items)?video.items:null;
  const savedBatches=Array.isArray(posts?.batches)?posts.batches:null;
  const reviewable=videoQueue&&savedBatches?
   videoQueue.filter(v=>v.owner_action_available).length+
   savedBatches.filter(b=>b.status==="pending_owner_approval").length:null;
  const videoContentApproved=videoQueue?videoQueue.filter(v=>v.status==="approved").length:null;
  const standardApproved=savedBatches?savedBatches.filter(b=>
   ["approved_pending_handoff","handoff_pending","reported_unverified"].includes(b.status)).length:null;
  const live=lifecycle?.schema==="ewm-social-lifecycle-v1"?lifecycle.summary:null;
  const execution=lifecycle?.schema==="ewm-social-lifecycle-v1"?lifecycle.execution:null;
  const everReported=live?(whole(live.scheduled_reported_unverified)+whole(live.published_reported_unverified)):null;
  const confirmedPub=published?.live_provider_check===false&&
   Number.isInteger(published.verified_published_count)?
    whole(published.verified_published_count):null;
  const display=n=>n===null?"Not checked":String(n);
  const stage=document.createDocumentFragment();
  stage.append(
   box("1. Received",display(originals),"Original videos and images verified in private Cloudflare storage"),
   box("2. Ready for approval",display(reviewable),"Finished post batches and videos currently needing a decision"),
   box("3. Approved",standardApproved===null&&videoContentApproved===null?"Not checked":
    display(standardApproved)+" batch / "+display(videoContentApproved)+" video",
    "Ordinary post batch approvals and video content approvals are different permissions"),
   box("4. Scheduled",live?
    whole(live.scheduled_provider_confirmed)+" provider-confirmed / "+
     whole(live.scheduled_reported_unverified)+" reported":"Not checked",
    "Current finished post batches only. Reports without independent provider IDs are provisional."),
   box("5. Published",live?
    whole(live.published_provider_confirmed)+" provider-confirmed":"Not checked",
    (confirmedPub===null?"Live publication history unavailable":
     confirmedPub+" separate historical post(s) have stored provider evidence. Not a live platform poll.")),
   box("6. Publishing follow-through",execution?
    whole(execution.counts?.schedule)+" to schedule · "+
    whole(execution.counts?.verify)+" to verify":"Not checked",
    "Internal system jobs only. Reported schedules are not counted as independently confirmed; no repeat approval.")
  );
  host.replaceChildren(stage);
  const blocked=execution?.counts?.hold||0;
  note.textContent="Your one approval authorises the exact post; the system carries the publishing jobs. "+
   "Provider readback—not a ChatGPT or Work report—confirms the schedule or publication."+
   (blocked?" "+blocked+" item(s) need a corrected time or provider route.":"");
 }
 document.addEventListener("ewm-social-updated",()=>void refresh());
 void refresh();
}
