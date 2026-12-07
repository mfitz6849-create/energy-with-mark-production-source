const host=document.getElementById("native-agent-operations");
if(host){
 const $=id=>document.getElementById(id);
 const create=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
 async function load(){
  $("native-operations-status").textContent="Reading native scheduled work…";
  try{
   const r=await fetch("/api/crm/native-agents?view=operations",{credentials:"same-origin",cache:"no-store"});
   const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.code==="native_agent_schema_pending"?"The native Worker has not yet initialised the production tables.":"Live agent records unavailable.");
   const runs=$("native-operations-runs"),jobs=$("native-operations-jobs");
   runs.replaceChildren();jobs.replaceChildren();
   for(const agent of d.runs||[]){
    const label=create("p",agent.agent.replaceAll("_"," ")+" · "+agent.status+" · "+agent.started_at);
    runs.append(label);
   }
   for(const job of [...(d.owner_decisions||[]),...(d.delegated||[])]){
    const card=create("article"),title=create("strong",job.title),desc=create("p",job.detail),a=create("a",job.status==="waiting_owner"?"Open decision":"Open work area");
    a.href=job.action_href;a.className="btn";card.className="today-panel";card.append(title,desc,a);jobs.append(card);
   }
   const policies=Number(d.approved_campaign_policies||0),sent=Number(d.confirmed_outreach_sends_last_7_days||0);
   const intel=d.intelligence_summary||{};
   $("native-operations-status").textContent=(d.runs||[]).length+" native agent reports · "+
    d.knowledge_count+" Knowledge Hub findings · "+(d.owner_decisions||[]).length+
    " owner decisions · "+policies+" active approved campaign policies · "+
    sent+" confirmed email deliveries in the last 7 days · "+
    Number(intel.source_checked_findings||0)+" source-checked intelligence findings · "+
    Number(intel.internal_tasks_assigned||0)+" intelligence tasks assigned · "+
    Number(intel.internal_tasks_completed||0)+" intelligence tasks completed. Internal assignments do not prove website changes, customer contacts or financial results; they are not proof of full agent autonomy.";
  }catch(e){$("native-operations-status").textContent=e instanceof Error?e.message:"Agent status unavailable.";}
 }
 $("native-operations-refresh")?.addEventListener("click",load);
 void load();
}