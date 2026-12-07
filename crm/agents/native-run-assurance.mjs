// Production-only readback of native Worker records. No synthetic activity or workflow certification.
const panel=document.getElementById("native-run-assurance");
if(panel){
 const status=document.getElementById("native-assurance-status");
 const list=document.getElementById("native-assurance-list");
 const refresh=document.getElementById("native-assurance-refresh");
 const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=String(text||"");return el;};
 const timeText=iso=>{
  if(!iso||!Number.isFinite(Date.parse(iso)))return "not yet recorded";
  return new Date(iso).toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short",timeZone:"Australia/Melbourne"});
 };
 const labels={needs_attention:"Schedule needs repair",findings_need_attention:"Specialist findings to address",
  no_evidence:"No recorded run",gathering_evidence:"Building evidence",
  repeatable_runs_recorded:"Repeated runs recorded"};
 async function read(){
  status.textContent="Checking actual Production records…";
  list.replaceChildren();
  try{
   const response=await fetch("/api/crm/native-agents?view=assurance",{credentials:"same-origin",cache:"no-store"});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||!data.ok)throw Error(data.error||"Live agent records cannot be read.");
   for(const agent of data.agents||[]){
    const card=node("article",""),title=node("h3",agent.label);
    const state=node("p",labels[agent.state]||"Unverified");
    const detail=node("p","Last recorded run: "+timeText(agent.latest_started_at)+
      " · Result: "+(agent.latest_status||"none")+
      " · Completed scheduled windows: "+Number(agent.completed_windows||0)+
      " · Worker version that ran: "+(agent.running_worker_version_id?
       String(agent.running_worker_version_id).slice(0,8):"not yet recorded"));
    const note=node("p",agent.overdue?"A scheduled run has not been recorded in its expected window.":
      agent.state==="findings_need_attention"?"The scheduled run finished, but its work identified issues for the specialist team.":
      agent.state==="repeatable_runs_recorded"?"Scheduled execution is evidenced; customer outcomes are checked separately.":
      "More successful scheduled runs are needed to establish repeatability.");
    card.className="today-panel";note.className="crm-meta";
    card.append(title,state,detail,note);list.append(card);
   }
   const unknown=(data.agents||[]).filter(x=>x.state==="no_evidence").length;
   const release=data.live_pages_release?
    "Live website revision: "+String(data.live_pages_release).slice(0,10)+
      (data.live_pages_branch?" ("+data.live_pages_branch+")":"")+". ":
    "Live website revision: not supplied by hosting. ";
   const health=Number(data.attention_count||0)>0?
    data.attention_count+" native agent schedules need investigation. Routine recovery remains automated where possible.":
    unknown>0?unknown+" native agent schedules have no recorded activity yet; operations remain unverified.":
    Number(data.findings_count||0)>0?data.findings_count+" agents completed their schedule with specialist findings to address. No scheduler fault was inferred.":
    "Recorded native schedules have no current failure flag. Business outcomes still require separate verification.";
   status.textContent=release+health;
  }catch(error){
   status.textContent=error instanceof Error?error.message:"Production agent records are unavailable.";
  }
 }
 refresh?.addEventListener("click",read);
 void read();
}
