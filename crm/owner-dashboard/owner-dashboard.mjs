import {buildOwnerDashboard} from "./owner-advice-policy.mjs";
import {buildDailyWorkPlan,melbourneLocalInstant} from "../daily-plan-policy.mjs";
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined&&txt!==null)n.textContent=String(txt);if(cls)n.className=cls;return n;};
const root=document.getElementById("owner-dashboard");
const cards=document.getElementById("owner-kpis");
const primary=document.getElementById("owner-priority");
const queue=document.getElementById("owner-actions");
const team=document.getElementById("owner-specialist-work");
const panel=document.getElementById("owner-instructions");
const schedule=document.getElementById("owner-schedule");
const chart=document.getElementById("owner-chart");
const chartStatus=document.getElementById("owner-chart-status");
const status=document.getElementById("owner-dashboard-status");
const warning=document.getElementById("owner-dashboard-warning");
let current=null,chosen=null;
function openDetails(scroll=false){
 const d=document.getElementById("owner-detailed-work");
 if(d)d.open=true;
 if(scroll)d?.scrollIntoView({behavior:"smooth",block:"start"});
}
function revealFocus(){
 if(new URLSearchParams(location.search).has("focus_enquiry")||/^#(?:crm-enquiry-|followup-|assessment-activation)/.test(location.hash))openDetails();
}
revealFocus();window.addEventListener("hashchange",revealFocus);
function link(text,href,cls){
 const a=el("a",text,cls);
 a.href=/^\/(?:crm|learn)\//.test(href)?href:"/crm/";
 return a;
}
const countText=(m)=>m.value==null?"Not verified":(m.capped?"At least ":"")+Number(m.value).toLocaleString("en-AU");
function renderKPIs(view){
 cards.replaceChildren();
 for(const m of view.metrics){
  const box=el("div",null,"owner-kpi");
  box.append(el("strong",countText(m)),el("span",m.name));
  cards.append(box);
 }
}
function addDefinition(dl,label,value){
 const row=el("div",null,"owner-definition");
 row.append(el("dt",label),el("dd",value));
 dl.append(row);
}
function showBrief(task){
 chosen=task;
 panel.replaceChildren();
 const top=el("div",null,"owner-brief-head");
 top.append(el("h3",task.title),el("span",task.status,"owner-note"));
 panel.append(top);
 const dl=el("dl",null,"owner-brief-definitions");
 for(const [label,value] of [["Who",task.who],["What",task.what],["Where",task.where],["When",task.when],["Why",task.why]])addDefinition(dl,label,value);
 panel.append(dl);
 if(task.decision){
  const block=el("div",null,"owner-decision");
  block.append(el("h4","Decision to make"),el("p",task.decision.question),el("strong","My recommendation"),el("p",task.decision.recommendation));
  const choices=el("ul",null,"owner-decision-choices");
  for(const option of task.decision.options)choices.append(el("li",option));
  block.append(choices,el("p","These are choices to consider, not approval or completion buttons. Use the original record to save your actual decision.","owner-note"));
  panel.append(block);
 }
 panel.append(el("h4","How — your exact next steps"));
 const steps=el("ol",null,"owner-steps");
 for(const s of task.how)steps.append(el("li",s));
 panel.append(steps);
 if(Array.isArray(task.questions)&&task.questions.length){
  const q=el("section",null,"owner-brief-questions");
  q.append(el("h4","Questions to check before deciding"));
  const list=el("ul");
  for(const question of task.questions)list.append(el("li",question));
  q.append(list);panel.append(q);
 }
 const finish=el("div",null,"owner-brief-finish");
 finish.append(el("strong","How you will know the action is finished"),el("p",task.doneWhen));
 panel.append(finish);
 const evid=el("div",null,"owner-brief-evidence");
 evid.append(el("strong","What the records show"),el("p",task.evidence),el("strong","Before you proceed"),el("p",task.approval.replaceAll("_"," ")+". The original workflow must confirm any actual action."));
 panel.append(evid);
 const actions=el("div",null,"owner-brief-buttons");
 const match=/[?&]focus_enquiry=([0-9a-f-]{36})(?:&|#|$)/i.exec(task.href||"");
 if(match&&["customers","assessments"].includes(task.source)){
  actions.append(link("Open guided customer page","/crm/customers/?focus_enquiry="+encodeURIComponent(match[1]),"owner-button owner-button-primary"));
 }
 actions.append(link("Open the original work and forms",task.href,"owner-button"));
 const copy=el("button","Copy my complete action brief","owner-button");
 copy.type="button";
 copy.addEventListener("click",async()=>{
  const info=["Action: "+task.title,...[["Who",task.who],["What",task.what],["Where",task.where],["When",task.when],["Why",task.why]].map(a=>a.join(": ")),"How:",...task.how.map((s,i)=>(i+1)+". "+s),
   "Questions to check:",...(task.questions||[]).map((s,i)=>(i+1)+". "+s),"Finished when: "+task.doneWhen,...(task.decision?["Decision: "+task.decision.question,"Recommendation: "+task.decision.recommendation,"Possible choices: "+task.decision.options.join("; ")]:[]),"Evidence: "+task.evidence,"Permission check: "+task.approval,"Status: "+task.status].join("\n");
  try{await navigator.clipboard.writeText(info);copy.textContent="Brief copied";}
  catch{copy.textContent="Copy unavailable — use the instructions above";}
 });
 actions.append(copy);panel.append(actions);
 panel.hidden=false;
}
function renderActions(view){
 queue.replaceChildren();primary.replaceChildren();
 const items=view.ownerActions;
 if(!items.length){
  primary.append(el("h3",view.verifiedToday&&view.verifiedAgents&&view.warnings.length===0?"No owner action is currently flagged":"No owner action can be confirmed"));
  primary.append(el("p",view.verifiedToday&&view.verifiedAgents&&view.warnings.length===0?"No immediate owner decision appears in the checked records. Specialist research or diagnostics may still be waiting separately.":"Some records could not be checked. This does not establish that all work is finished."));
  primary.append(link("Open guided customer records","/crm/customers/","owner-button"));
  queue.append(el("p","No owner action is confirmed in the available records.","owner-note"));
  panel.hidden=true;return;
 }
 const first=items[0];
 primary.append(el("span",first.priority===0?"Overdue customer commitment":"Recommended next action","owner-priority-label"));
 primary.append(el("h3",first.title));
 primary.append(el("p",first.customer_name?first.customer_name+" — "+first.why:first.why));
 primary.append(el("p","Who: "+first.who,"owner-priority-who"));
 const show=el("button","Show my complete instructions","owner-button owner-button-primary");
 show.type="button";show.addEventListener("click",()=>{showBrief(first);panel.scrollIntoView({behavior:"smooth",block:"nearest"});});
 primary.append(show);
 const heading=el("p",items.length+" owner actions from checked records. The first three are shown; select any action for complete instructions.","owner-note");
 queue.append(heading);
 for(const item of items.slice(0,3)){
  const b=el("button",null,"owner-action-row");
  b.type="button";
  const heading=el("strong",item.title);
  const lower=el("span",item.customer_name?item.customer_name+" · "+item.who:item.who);
  b.append(heading,lower);
  b.addEventListener("click",()=>showBrief(item));
  queue.append(b);
 }
 if(items.length>3){
  const expand=el("details",null,"owner-more-actions");
  expand.append(el("summary","See all "+items.length+" recommended actions"));
  for(const item of items.slice(3)){
   const b=el("button",item.title+(item.customer_name?" — "+item.customer_name:""),"owner-action-row");
   b.type="button";b.addEventListener("click",()=>showBrief(item));expand.append(b);
  }
  queue.append(expand);
 }
 panel.hidden=true;
}
async function calculateTimedPlan(today){
 if(!today||!Array.isArray(today.ordered_plan?.items)||!/^\d{4}-\d{2}-\d{2}$/.test(today.day||""))return null;
 const now=new Date(),end=melbourneLocalInstant(today.day,16,30);
 if(!end||now.getTime()>=Date.parse(end))return null;
 const params=new URLSearchParams({start:now.toISOString(),end});
 const availability=await read("/api/crm/calendar/availability?"+params.toString());
 if(!Array.isArray(availability.busy))return null;
 const plan=buildDailyWorkPlan({day:today.day,items:today.ordered_plan.items,busy:availability.busy,now});
 return plan.error?null:plan;
}
function renderSpecialists(view){
 if(!team)return;
 team.replaceChildren();
 const list=view.specialistActions;
 if(!view.verifiedAgents){
  team.append(el("p","Specialist work could not be read. This does not mean all agents are finished.","owner-note"));
  return;
 }
 if(!list.length){
  team.append(el("p","No specialist-only action was returned by the checked source groups. This is not proof that every agent has completed all work.","owner-note"));
  return;
 }
 team.append(el("p",list.length+" specialist items identified. They are assigned for review, not verified as running or completed. You do not need to act unless an approval or account permission is specifically requested.","owner-note"));
 const types={prospects:"Sales and prospect research",knowledge:"Knowledge and media checks",website:"Website improvements",integrations:"Service connections",diagnostics:"System maintenance"};
 for(const item of list.slice(0,5)){
  const entry=el("div",null,"owner-specialist-item");
  const caption=el("div");
  caption.append(el("strong",types[item.source]||"Specialist work"),el("p",item.title,"owner-note"));
  const btn=el("button","View the work brief","owner-button");
  btn.type="button";
  btn.addEventListener("click",()=>{showBrief(item);panel.scrollIntoView({behavior:"smooth",block:"nearest"});});
  entry.append(caption,btn);team.append(entry);
 }
 if(list.length>5)team.append(el("p",(list.length-5)+" further specialist items can be reviewed in the existing agent workspace.","owner-note"));
 team.append(link("Open specialist work queue","/crm/agents/","owner-button"));
}
function renderSchedule(view,calendar,timedPlan){
 schedule.replaceChildren();
 const list=el("ol",null,"owner-daily-list");
 if(timedPlan&&timedPlan.blocks.length){
  for(const block of timedPlan.blocks){
   const li=el("li");
   const fmt=value=>new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",hour:"numeric",minute:"2-digit"}).format(new Date(value));
   const label=fmt(block.start)+"–"+fmt(block.end)+" · "+block.label;
   if(block.type==="task"){
    const a=link(label+" · "+block.action,"/crm/?focus_enquiry="+encodeURIComponent(block.id)+"#crm-enquiry-"+encodeURIComponent(block.id));
    li.append(a);
   }else li.append(el("strong",label));
   list.append(li);
  }
  for(const item of timedPlan.unscheduled)list.append(el("li","Not scheduled: "+item.action));
 }else{
  for(const item of view.ownerActions.slice(0,5)){
   const li=el("li");
   li.append(el("strong",item.title),el("span",item.when));
   list.append(li);
  }
  if(!view.ownerActions.length)list.append(el("li",view.warnings.length?"Customer work could not be fully checked.":"No recorded customer task needs ranking in this view."));
 }
 schedule.append(list);
 const calendarLine=el("p",null,"owner-note");
 if(!calendar)calendarLine.textContent="Confirmed Calendar commitments could not be checked. No free time has been assumed.";
 else if(calendar.error)calendarLine.textContent="Calendar unavailable: "+calendar.error+". No meeting slots have been assumed.";
 else if(Array.isArray(calendar.events)){
  calendarLine.textContent=calendar.events.length+" Calendar busy or confirmed commitments returned today. Check the appointment details in the existing Calendar panel before planning a call.";
 }else calendarLine.textContent="Calendar result did not confirm appointments.";
 schedule.append(calendarLine,el("p",timedPlan?"Timings are recommended using recorded Calendar busy periods. No tasks or appointments were booked; lunch is protected for 45 minutes.":"Suggested order, not reserved times. Workday 8:30 am–4:30 pm Melbourne; keep at least 45 minutes for lunch.","owner-note"));
 const button=el("button","Prepare a timed workday plan","owner-button");
 button.type="button";
 button.addEventListener("click",()=>{
  openDetails(true);
  const original=document.getElementById("owner-workday-panel");
  original?.scrollIntoView({behavior:"smooth",block:"start"});
  document.getElementById("owner-workday-plan")?.focus();
 });
 schedule.append(button);
}
function chartRows(container,entries,description){
 container.replaceChildren();
 const available=entries.filter(x=>x.value!=null&&Number.isFinite(Number(x.value))&&Number(x.value)>=0);
 if(!available.length){container.append(el("p","No verified chart data is available.","owner-note"));return;}
 const max=Math.max(...available.map(x=>Number(x.value)),1);
 for(const m of entries){
  const row=el("div",null,"owner-bar-row");
  const head=el("div",null,"owner-bar-head");
  head.append(el("span",m.label),el("strong",m.value==null?"—":(m.capped?"At least ":"")+Number(m.value).toLocaleString("en-AU")));
  const track=el("div",null,"owner-bar-track");
  const bar=el("div",null,"owner-bar-fill");
  bar.style.width=m.value==null?"0%":Math.max(0,Math.min(100,Number(m.value)/max*100))+"%";
  track.append(bar);row.append(head,track);container.append(row);
 }
 container.append(el("p",description,"owner-note"));
}
function renderPerformance(view,assessments){
 const metrics=view.metrics;
 chartRows(chart,metrics.map(m=>({label:m.name,value:m.value,capped:m.capped})),"Recorded counts from the CRM. These measure different types of activity and are not a sales conversion funnel.");
 const assessmentNode=document.getElementById("owner-assessment-chart");
 const s=assessments?.counts;
 if(s&&assessments.ok!==false){
  chartRows(assessmentNode,[
   {label:"Bills recorded",value:s.with_bills},
   {label:"Bill figures reviewed",value:s.checked},
   {label:"Real PDFs returned",value:s.returned},
   {label:"Reports delivered (confirmed)",value:assessments.delivery_available?s.sent_confirmed:null},
   {label:"Follow-ups planned",value:s.follow_up_planned}
  ],"Assessment stage counts are evidence summaries, not a conversion rate. "+(assessments.truncated?"Latest 200 enquiries only. ":"")+"Only matching Sent-folder receipts count as confirmed delivery.");
 }else{
  assessmentNode.replaceChildren(el("p","Assessment progress is not verified in this view.","owner-note"));
 }
 chartStatus.textContent="No commission income is shown because verified payment information is not available in these feeds. Unknown does not mean zero.";
}
async function read(path){
 const r=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(data.error||"This record source is unavailable.");
 return data;
}
async function load(){
 if(!root)return;
 status.textContent="Checking your saved business records…";
 const [a,b,c,d]=await Promise.allSettled([
  read("/api/crm/today-summary"),
  read("/api/crm/agent-operations"),
  read("/api/crm/assessment-activation"),
  read("/api/crm/calendar/events")
 ]);
 const view=buildOwnerDashboard(a.status==="fulfilled"?a.value:null,b.status==="fulfilled"?b.value:null);
 current=view;
 const errors=[...view.warnings];
 if(c.status==="rejected")errors.push("Assessment progress could not be verified.");
 if(d.status==="rejected")errors.push("Calendar commitments could not be verified.");
 warning.replaceChildren();
 if(errors.length){const p=el("p",errors.join(" "),"owner-warning-text");warning.append(p);}else warning.append(el("p","Customer priorities and specialist sources responded. External outcomes still require provider confirmation.","owner-note"));
 renderKPIs(view);renderActions(view);renderSpecialists(view);
 let timedPlan=null;
 if(a.status==="fulfilled"){
  try{timedPlan=await calculateTimedPlan(a.value);}
  catch{/* Keep read-only priority order when provider availability is unavailable. */}
 }
 renderSchedule(view,d.status==="fulfilled"?d.value:{error:"Not checked"},timedPlan);
 renderPerformance(view,c.status==="fulfilled"?c.value:null);
 status.textContent=(view.verifiedToday||view.verifiedAgents?"Updated from the accessible owner records.":"We could not verify current owner records.")+" No messages, bookings or CRM changes were made by this screen.";
}
document.getElementById("owner-refresh")?.addEventListener("click",()=>void load());
document.querySelectorAll("[data-open-owner-details]")?.forEach(node=>node.addEventListener("click",event=>{
 event.preventDefault();openDetails(true);
}));
if(root)void load();
