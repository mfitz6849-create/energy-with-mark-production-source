// Read-only native agent decisions on Today. Does not approve, send or run jobs.
const host=document.getElementById("native-agent-brief");
if(host){
 const msg=document.getElementById("native-agent-status"),items=document.getElementById("native-agent-items");
 const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e};
 async function load(){
  try{
   const r=await fetch("/api/crm/native-agents?view=today",{credentials:"same-origin",cache:"no-store"});
   const data=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(data.code==="native_agent_schema_pending"?"Native agents are awaiting their first production Worker run.":"Agent records unavailable.");
   items.replaceChildren();
   for(const task of data.owner_decisions||[]){
    const card=el("article"),heading=el("strong",task.title),detail=el("p",task.detail);
    const link=el("a","Open this one job");link.href="/crm/work/?native_id="+encodeURIComponent(String(task.id));link.className="btn primary";
    card.className="task";card.append(heading,detail,link);items.append(card);
   }
   msg.textContent=(data.owner_decisions||[]).length+" native agent decision(s) · "+
    data.delegated_count+" routine jobs delegated · "+data.knowledge_count+" shared research findings.";
   if(!(data.owner_decisions||[]).length)items.append(el("p","No new native agent approvals are waiting. Routine research stays with the agents."));
  }catch(e){
   msg.textContent=e instanceof Error?e.message:"Native agents could not be checked.";
   items.replaceChildren();
  }
 }
 document.getElementById("native-agent-refresh")?.addEventListener("click",load);
 void load();
}