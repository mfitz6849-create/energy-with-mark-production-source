(()=>{
const $=selector=>document.querySelector(selector),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const link=(text,href)=>{const n=el("a",text);n.href=/^\/(?:crm|learn)\//.test(href)?href:"/crm/";return n;};
const status=$("#agent-status"),team=$("#agent-team"),queue=$("#agent-queue"),filter=$("#agent-filter"),priority=$("#agent-priority");
let data=null;
function brief(task){
 return {schema:"ewm-internal-ai-work-brief-v1",agent:task.agent,topic:task.title,workstream:task.source,priority:task.priority,
  instructions:task.detail,context:"Open owner-authenticated CRM for specific facts. No customer names, email, enquiry IDs or bill data are contained in this briefing.",
  permitted:["research","draft_unsent_internal_recommendation","identify_missing_evidence"],
  forbidden:["send_customer_message","publish","book_calendar","approve_proposal","change_suppression","spend_money"],
  status:"owner_launched_draft_only_no_external_execution"};
}
function draw(){
 if(!data)return;
 team.replaceChildren();for(const role of data.agents){
  const card=el("article",undefined,"agent-card");
  card.append(el("h3",role.name),el("span",role.suggested_work_count+" source-backed queue items","agent-pill"));
  card.append(el("p",role.purpose),el("p","Execution: "+role.execution,"agent-meta"),
    el("p","Evidence: "+role.evidence,"agent-meta"),link("Open specialist workflow",role.entry));
  team.append(card);
 }
 const selected=data.queue.filter(x=>(!filter.value||x.agent===filter.value)&&(!priority.value||String(x.priority)===priority.value));
 queue.replaceChildren();$("#agent-queue-status").textContent=selected.length+" of "+data.queue.length+" suggested actions shown. No agent action was executed.";
 if(!selected.length)queue.append(el("p","No matching work in the available sources. Check the unavailable-source warning before assuming the queue is empty."));
 for(const task of selected){
  const card=el("article",undefined,"agent-work"),role=data.agents.find(r=>r.id===task.agent);
  card.append(el("p",(role?.name||task.agent)+" · priority "+task.priority,"agent-meta"),el("h3",task.title),el("p",task.detail),
   el("p","Approval: "+task.approval+" · "+task.status,"agent-meta"));
  const actions=el("div",undefined,"agent-buttons");actions.append(link("Open original CRM work",task.href));
  const b=el("button","Copy privacy-safe AI brief");b.type="button";
  b.addEventListener("click",async()=>{
   try{await navigator.clipboard.writeText(JSON.stringify(brief(task),null,2));
     $("#agent-queue-status").textContent="Internal draft brief copied. No customer identity, message, calendar action or publication was transmitted.";}
   catch{$("#agent-queue-status").textContent="Clipboard unavailable; open the existing CRM work item instead.";}
  });
  actions.append(b);card.append(actions);queue.append(card);
 }
}
async function refresh(){
 $("#agent-refresh").disabled=true;
 try{
  const res=await fetch("/api/crm/agent-operations",{credentials:"same-origin",headers:{accept:"application/json"},cache:"no-store"});
  const response=await res.json();if(!res.ok)throw Error(response.error||"Agent operations unavailable.");
  if(!Array.isArray(response.agents)||response.agents.length!==10)throw Error("Expected ten configured agents.");
  data=response;
  status.textContent="Production CRM checked at "+new Date(data.observed_at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne"})+". No external action was initiated.";
  const metrics=$("#agent-metrics");metrics.replaceChildren();
  for(const [caption,count] of [["Suggested actions",data.summary.suggested],["Urgent/overdue",data.summary.urgent],["Owner/provider checks",data.summary.review_or_provider_gate],["Unavailable sources",data.summary.unavailable_sources]]){
   const c=el("div",undefined,"agent-metric");c.append(el("strong",count),el("p",caption));metrics.append(c);
  }
  $("#agent-warning").textContent=data.source_failures.length?"Unavailable sources: "+data.source_failures.join(", ")+". Investigation items are now assigned to System Steward; missing data is NOT zero work.":data.queue_capped?"Some source lists have reached their display cap; open specialist CRM views for the remainder.":"All ten CRM source groups responded. Website events are not search traffic, and integration records do not prove provider operation.";
  if(!filter.dataset.ready){for(const r of data.agents.filter(x=>x.id!=="business-manager")){const opt=el("option",r.name);opt.value=r.id;filter.append(opt);}filter.dataset.ready="1";}
  draw();
 }catch(err){status.textContent=err instanceof Error?err.message:"The agent queue failed to load.";$("#agent-warning").textContent="No workload result is certified. Continue using existing CRM sections.";}
 finally{$("#agent-refresh").disabled=false;}
}
$("#agent-refresh")?.addEventListener("click",refresh);filter?.addEventListener("change",draw);priority?.addEventListener("change",draw);void refresh();
})();