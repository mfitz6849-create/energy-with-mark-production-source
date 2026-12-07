// Lightweight owner-facing summary: native platform bookings are authoritative,
// CRM records AFTER the booking. Never route publication through CRM approvals.
const host=document.getElementById("social-production-pulse");
if(host){
 const state=document.getElementById("social-production-status");
 const details=document.getElementById("social-production-details");
 const last=document.getElementById("social-production-last");
 const count=n=>Number.isFinite(Number(n))?Math.max(0,Number(n)):0;
 const read=async path=>{
  const r=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(!r.ok||r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
   throw Error("Signed-in reporting unavailable.");
  return r.json();
 };
 const when=value=>{
  const d=new Date(value||"");
  if(!Number.isFinite(d.getTime()))return "time not verified";
  return new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",day:"numeric",month:"short",
   year:"numeric",hour:"numeric",minute:"2-digit"}).format(d)+" Melbourne";
 };
 let busy=false;
 const refresh=async()=>{
  if(busy)return;
  busy=true;state.textContent="Checking direct platform booking reports…";
  try{
   const [native,production]=await Promise.allSettled([
    read("/api/crm/social-native-receipts"),
    read("/api/crm/social-production-manager")
   ]);
   const n=native.status==="fulfilled"&&native.value?.ok?native.value:null;
   const p=production.status==="fulfilled"&&production.value?.status==="production_queue_available"?
    production.value:null;
   if(!n&&!p)throw Error("No reporting source");
   if(n){
    const scheduled=count(n.scheduled_reports),published=count(n.published_reports_unverified);
    state.textContent=scheduled+" native platform booking report"+(scheduled===1?"":"s")+
     " saved. "+published+" publication report(s) await independent confirmation.";
    details.textContent="Direct native publishing does not require CRM approval. "+
     (p?"Production queue: "+count(p.count)+" current specialist item(s). ":"")+
     "These counts reflect Work/owner receipts, not a live platform poll.";
    const latest=Array.isArray(n.receipts)?n.receipts[0]:null;
    last.textContent=latest?"Latest saved: "+String(latest.platform||"")+" · "+
     when(latest.scheduled_at)+" · provider ID "+String(latest.provider_post_id||"not supplied")+
     ". Scheduled does not mean published.":"No direct-native receipt saved yet. Platform schedules operate independently.";
   }else{
    state.textContent="Direct native receipt readback unavailable; existing posts are unaffected.";
    details.textContent="Production inventory available. Native booking and publication totals have not been verified.";
    last.textContent="";
   }
  }catch{
   state.textContent="Native booking reports could not be checked. Existing platform schedules are unaffected.";
   details.textContent="Social Media contains the saved publishing history; no CRM approval is needed for direct posts.";
   last.textContent="";
  }finally{busy=false;}
 };
 document.getElementById("refresh")?.addEventListener("click",()=>void refresh());
 document.addEventListener("ewm-social-updated",()=>void refresh());
 void refresh();
}
