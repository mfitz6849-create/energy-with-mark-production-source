(async()=>{const node=document.getElementById("agent-today-status");if(!node)return;
 try{const r=await fetch("/api/crm/agent-operations",{credentials:"same-origin",headers:{accept:"application/json"},cache:"no-store"});
 const d=await r.json();if(!r.ok)throw Error(d.error||"Unavailable");
 node.textContent=d.summary.suggested+" source-backed specialist actions; "+d.summary.urgent+" overdue; "+d.summary.unavailable_sources+" source groups unavailable. No automated task was executed.";
 }catch{node.textContent="The AI queue cannot be verified. Use the normal Today tasks and CRM while checking the connection.";}})();