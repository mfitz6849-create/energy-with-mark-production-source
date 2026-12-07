// Read-only publishing results for the owner. Saved provider evidence, not live
// polling and not an automation trigger. Never schedules or approves posts.
const panel=document.getElementById("ewm-published-results");
if(panel){
 const status=document.getElementById("ewm-published-results-status");
 const list=document.getElementById("ewm-published-results-list");
 const refresh=document.getElementById("ewm-published-results-refresh");
 const make=(tag,content,className)=>{
  const el=document.createElement(tag);
  if(content!==undefined)el.textContent=String(content);
  if(className)el.className=className;
  return el;
 };
 let loading=false;
 async function load(){
  if(loading)return;
  loading=true;refresh.disabled=true;
  status.textContent="Checking recorded publishing results…";
  list.replaceChildren();
  try{
   const r=await fetch("/api/crm/social-publishing-results",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
    throw Error("Sign in to your business system to see publishing results.");
   const data=await r.json().catch(()=>({}));
   if(!r.ok||!Array.isArray(data.records)||data.live_provider_check!==false||data.automatic_posting_authorised!==false)
    throw Error("The verified publication record could not be loaded.");
   const scheduled=Array.isArray(data.scheduled_provider_records)?data.scheduled_provider_records:[];
   const campaign=data.owner_campaign_plan;
   if(Array.isArray(campaign?.rows)){
    const planTitle=make("h3","Your 20-post campaign plan");
    const planSummary=make("p",campaign.metricool_scheduled+" posts recorded as scheduled at the old Metricool readback · "+
     campaign.native_unverified+" Native posts awaiting a direct platform schedule receipt."+
     (campaign.provider_mismatches?" "+campaign.provider_mismatches+" Metricool records need checking.":""));
    list.append(planTitle,planSummary);
    const planned=[...campaign.rows].sort((a,b)=>
     (a.date+" "+a.time).localeCompare(b.date+" "+b.time));
    function planLine(p){
     const item=make("article",undefined,"ewm-published-item");
     const when=new Date(p.date+"T"+p.time+":00+11:00");
     const readable=Number.isFinite(when.getTime())?
      when.toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short",timeZone:"Australia/Melbourne"}):
      p.date+" "+p.time;
     const state=p.status==="metricool_pending_confirmed"?"Scheduled at earlier Metricool check · current state unverified":
      p.status==="native_unverified"?"Native route · schedule not yet verified":
      "Metricool record needs checking";
     item.append(make("h4",p.reference+" — "+p.title),make("p",readable+" · "+state));
     return item;
    }
    for(const p of planned.slice(0,5))list.append(planLine(p));
    if(planned.length>5){
     const more=make("details");
     more.append(make("summary","See the other "+(planned.length-5)+" campaign slots"));
     for(const p of planned.slice(5))more.append(planLine(p));
     list.append(more);
    }
   }
   if(scheduled.length){
    const stamp=new Date(data.scheduled_last_verified_at||"");
    const verifiedAt=Number.isFinite(stamp.getTime())?
     stamp.toLocaleString("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}):
     "an earlier readback";
    const counts=data.scheduled_by_platform||{};
    const breakdown=["facebook","instagram","tiktok","youtube"]
      .map(name=>(Number(counts[name])||0)+" "+name).join(" · ");
    list.append(make("h3","Historical Metricool schedule snapshot — "+verifiedAt),
     make("p",breakdown),
     make("p",scheduled.length+" posts were pending at that earlier check. This is NOT the live planner and does not confirm whether they have now published, changed or been removed."));
    const planner=make("a","Open current Metricool planner");
    planner.href="https://app.metricool.com/planner/calendar?blogId=7085066";
    planner.target="_blank";planner.rel="noopener noreferrer";list.append(planner);
    const sorted=[...scheduled].sort((a,b)=>
      String(a.scheduled_local||"").localeCompare(String(b.scheduled_local||"")));
    function scheduledItem(p){
     const item=make("article",undefined,"ewm-published-item");
     const date=new Date(String(p.scheduled_local||"")+"+11:00");
     const when=Number.isFinite(date.getTime())?
      date.toLocaleString("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}):
      "Date unavailable";
     item.append(make("h4",(p.title||"Scheduled social post")+" — "+p.platform),
      make("p",when+" · Pending at last Metricool check"));
     if(p.source_association==="provider_only_unlinked_source")
      item.append(make("p","Previously recorded in Metricool; source link in the business library is still unverified.","ewm-published-caveat"));
     if(typeof p.planner_url==="string"&&p.planner_url.startsWith("https://app.metricool.com/planner/calendar?blogId=7085066&openWithPostUuid=")){
      const link=make("a","Open scheduled post in Metricool");
      link.href=p.planner_url;link.target="_blank";link.rel="noopener noreferrer";item.append(link);
     }
     return item;
    }
    for(const p of sorted.slice(0,5))list.append(scheduledItem(p));
    if(sorted.length>5){
     const more=make("details"),summary=make("summary","See other "+(sorted.length-5)+" scheduled posts");
     more.append(summary);
     for(const p of sorted.slice(5))more.append(scheduledItem(p));
     list.append(more);
    }
   }
   const records=data.records.filter(x=>x.status==="published"&&/^https:\/\/facebook\.com\/reel\/[0-9]+$/.test(x.public_url)).slice(0,5);
   if(records.length){
    status.textContent=scheduled.length+" posts in a historical Metricool snapshot and "+records.length+" published post"+(records.length===1?"":"s")+" with saved provider evidence. Current schedule not checked here.";
    for(const p of records){
     const item=make("article",undefined,"ewm-published-item");
     item.append(make("h3",p.title||"Published post"),
      make("p","Facebook Reel · Verified "+new Date(p.confirmed_date+"T12:00:00Z").toLocaleDateString("en-AU",{timeZone:"Australia/Melbourne",day:"numeric",month:"long",year:"numeric"})),
      make("p","Metricool confirmed publication. Facebook picture, caption and sound were checked for this test."));
     const link=make("a","Open published Facebook Reel");
     link.href=p.public_url;link.target="_blank";link.rel="noopener noreferrer";
     item.append(link);
     list.append(item);
    }
   }else{
    status.textContent=scheduled.length?scheduled.length+" posts in the historical Metricool snapshot; current status requires a live planner check.":"No confirmed scheduled or published records are saved here yet.";
   }
   list.append(make("p","This is saved provider evidence, not a live poll. Scheduled posts require a fresh provider check after publication; your existing approvals are sufficient permission for these exact posts.","ewm-published-caveat"));
  }catch(e){
   status.textContent=e instanceof Error?e.message:"Publishing results are unavailable.";
   list.append(make("p","No result is assumed. Previously saved posts are unchanged."));
  }finally{loading=false;refresh.disabled=false;}
 }
 refresh.addEventListener("click",load);
 void load();
}
