// One existing My Business section, loaded only when opened.
// No autonomous sending/approval or separate business-management workspace.
const box=document.getElementById("business-manager-priorities");
if(box){
 const status=document.getElementById("manager-priority-status"),
  host=document.getElementById("manager-priority-results");
 const n=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);return e};
 async function load(){
  status.textContent="Checking live business performance and specialist progress…";
  host.replaceChildren();
  try{
   const r=await fetch("/api/crm/native-agents?view=business_manager",{
    credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))throw Error("Owner sign-in is needed.");
   const x=await r.json();
   if(!r.ok||!x.ok||x.performance?.status!=="verified_source_counts")
    throw Error(x.error||"Business Manager figures cannot be verified.");
   const p=x.performance;
   host.append(n("p","Melbourne workday: "+p.melbourne_day+". "+p.unfinished_delegated_jobs+
    " unfinished delegated native specialist jobs; "+p.current_source_linked_findings+
    " source-linked findings in the current Knowledge Hub."));
   if(p.largest_supply_shortfall){
    host.append(n("p","Research priority: "+p.largest_supply_shortfall+
     ". The system compares new drafts prepared today and the existing reserve. Sending rules stay unchanged."));
   }
   for(const c of p.campaign_supply||[]){
    const card=n("article");card.className="ewm-knowledge-result";
    card.append(n("strong",c.label+" — possible email supply"),
     n("p","New source-checked draft emails today: "+c.newly_released_today+" of 10 target. "+
      "Previous unsent drafts in reserve: "+c.released_unsent_backlog+"."),
     n("small","New-draft gap today: "+c.shortfall_today+
      ". Each draft still needs final recipient, permission, suppression and sending checks."));
    host.append(card);
   }
   if(x.current_improvement_jobs?.length){
    host.append(n("h3","Existing improvements being followed through"));
    for(const job of x.current_improvement_jobs){
     const row=n("p",job.title+" — "+job.status+". "+job.detail);
     const a=n("a","Open existing job");a.href=job.action_href||"/crm/agents/";row.append(" ",a);
     host.append(row);
    }
   }
   status.textContent="Verified CRM counts. No customer email or campaign setting was changed.";
  }catch(e){status.textContent=(e instanceof Error?e.message:"Business results unavailable.")+
   " Unknown is not zero. No action was taken.";}
 }
 box.addEventListener("toggle",()=>{if(box.open)void load();});
}
