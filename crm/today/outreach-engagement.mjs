// Read-only outreach metrics accessible from Today, but loaded only when the
// owner opens the section. No extra work on the normal personal timetable.
const CAMPAIGNS=[
 {id:"e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506",label:"General Business"},
 {id:"f6b74e38-48ae-472e-94ac-e4e8075f4102",label:"Game On"}
];
const byId=x=>document.getElementById(x);
const el=(tag,value,cls)=>{
 const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);
 if(cls)n.className=cls;return n;
};
function metric(parent,name,value){
 parent.append(el("p",name+": "+(typeof value==="number"?value:"Not verified"),"muted"));
}
async function getCampaign(id){
 const r=await fetch("/api/crm/campaign-review?campaign_id="+encodeURIComponent(id),{
  credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}
 });
 if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))
  throw Error("Owner sign-in required");
 const value=await r.json().catch(()=>({}));
 if(!r.ok||value.ok!==true)throw Error(value.error||"CRM results unavailable");
 return value;
}
function showCampaign(host,info,data){
 const item=el("div",undefined,"planner-outreach-campaign");
 item.append(el("h3",info.label));
 const x=data.metrics||{},e=data.engagement||{};
 metric(item,"Provider-accepted emails",x.sent);
 metric(item,"Replies recorded",x.reply_received||0);
 metric(item,"Permanent delivery bounces",x.bounce||0);
 metric(item,"Temporary delivery failures",x.temporary_delivery_failures||0);
 metric(item,"Reputation holds requiring review",x.reputation_delivery_holds||0);
 metric(item,"Unclassified delivery issues",x.unclassified_delivery_issues||0);
 metric(item,"Unsubscribes",x.unsubscribed||0);
 if(e.tracking_available){
  metric(item,"Emails with tracking",e.tracked_sends);
  metric(item,"Estimated open signals",e.open_signals);
  metric(item,"Possible privacy-proxy opens",e.proxy_opens);
  metric(item,"Likely clicks (automated scans excluded)",e.likely_clicks);
  metric(item,"Website enquiries matched",e.website_enquiries_attributed);
  metric(item,"Assessment requests matched",e.assessment_requests_attributed);
  const note=el("p","Open-signal rate: "+(e.open_signal_rate_pct===null?"Not enough data":
   e.open_signal_rate_pct+"% of tracked sends")+". Open signals are estimates, not proof of reading or inbox delivery.","muted");
  item.append(note);
 }else item.append(el("p","Tracking evidence is not yet available for this campaign. Older plain-text emails have no open metrics.","muted"));
 const a=el("a","See results by sector and subject style");a.href="/crm/acquisition/#review-"+encodeURIComponent(info.id);
 item.append(a);host.append(item);
}
const details=byId("outreach-pulse"),status=byId("outreach-pulse-status"),host=byId("outreach-pulse-results");
async function load(){
 if(!details||!status||!host)return;
 status.textContent="Checking actual campaign results…";
 host.replaceChildren();
 const responses=await Promise.allSettled(CAMPAIGNS.map(c=>getCampaign(c.id)));
 let success=0;
 for(let i=0;i<CAMPAIGNS.length;i++){
  if(responses[i].status==="fulfilled"){
   showCampaign(host,CAMPAIGNS[i],responses[i].value);
   success++;
  }else{
   const p=el("p",CAMPAIGNS[i].label+": could not verify results; do not treat missing records as zero.","muted");
   host.append(p);
  }
 }
 status.textContent=success===CAMPAIGNS.length?
  "Live CRM figures. Reporting only; no emails sent or campaign settings changed.":
  "Some results are unavailable. Open Find Customers to investigate.";
}
details?.addEventListener("toggle",()=>{if(details.open)void load();});
