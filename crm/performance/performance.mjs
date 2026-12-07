import {businessPerformanceView} from "./performance-policy.mjs";
const get=id=>document.getElementById(id);
const root=get("perf-metrics"),notices=get("perf-warnings"),status=get("perf-status");
const actions=get("perf-actions"),brief=get("perf-brief");
const weekly=get("perf-enquiry-chart"),pipeline=get("perf-project-chart");
const income=get("perf-income-cards");
let current=null,chosen=null,readId=0;
const el=(tag,content,cls)=>{
 const v=document.createElement(tag);
 if(content!==undefined&&content!==null)v.textContent=String(content);
 if(cls)v.className=cls;
 return v;
};
const amount=value=>typeof value==="number"&&Number.isFinite(value)&&value>=0?
 new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",minimumFractionDigits:2,maximumFractionDigits:2}).format(value):"Not recorded";
const integer=metric=>metric.value===null?"Not verified":(metric.capped?"At least ":"")+metric.value.toLocaleString("en-AU");
function renderCards(view){
 root.replaceChildren();
 for(const item of view.cards){
  const card=el("div",null,"perf-metric");
  card.append(el("strong",integer(item)),el("span",item.label),el("small",item.source,"perf-hint"));
  root.append(card);
 }
}
function chart(node,items,emptyText){
 node.replaceChildren();
 if(!items.length||items.every(x=>x.value===null)){
  node.append(el("p",emptyText,"perf-hint"));return;
 }
 const max=Math.max(1,...items.map(x=>x.value??0));
 for(const item of items){
  const block=el("div",null,"perf-bar");
  const head=el("div",null,"perf-bar-head");
  head.append(el("span",item.label),el("strong",integer(item)));
  const track=el("div",null,"perf-bar-track");
  const fill=el("div",null,"perf-bar-fill");
  fill.style.width=item.value===null?"0%":Math.max(0,Math.min(100,item.value/max*100))+"%";
  track.append(fill);
  block.append(head,track);
  if(item.source)block.append(el("p",item.source,"perf-hint"));
  node.append(block);
 }
}
function buildFinance(view){
 income.replaceChildren();
 const rev=view.revenue;
 if(!rev){
  income.append(el("p","Commission figures could not be verified. This is not proof that no commission is owed or received.","perf-hint"));
  get("perf-income-status").textContent=view.revenue_status;return;
 }
 const numbers=[
  ["Marked received in CRM",amount(rev.owner_reported_received_aud),"Owner-reported only · "+(rev.received_amounts_recorded??0)+" amount(s) recorded"],
  ["Expected or invoiced",amount(rev.owner_reported_expected_aud),"Owner-reported projections, not cash received"],
  ["Commission records",rev.reconciled_versions.toLocaleString("en-AU"),"Latest saved status for each exact proposal version"]
 ];
 for(const [label,value,description] of numbers){
  const card=el("div",null,"perf-finance-box");
  card.append(el("span",label),el("strong",value),el("small",description,"perf-hint"));
  income.append(card);
 }
 const missing=rev.received_amounts_missing??0;
 get("perf-income-status").textContent=view.revenue_status+
  (missing?" · "+missing+" received-status record(s) have no usable amount and are excluded from the total.":"");
}
function definition(dl,label,value){
 const row=el("div");
 row.append(el("dt",label),el("dd",value));
 dl.append(row);
}
function choose(item){
 chosen=item;
 brief.replaceChildren(el("h3",item.title));
 const definitionList=el("dl");
 for(const [label,value] of [["Who",item.who],["What",item.what],["Where",item.where===undefined?"Original business workspace":item.where],["When",item.when],["Why",item.why]])definition(definitionList,label,value);
 brief.append(definitionList,el("h4","Exactly what I recommend you do"));
 const steps=el("ol");
 for(const s of item.how)steps.append(el("li",s));
 brief.append(steps);
 const finished=el("div",null,"perf-finish");
 finished.append(el("strong","How you will know this is finished"),el("p",item.finished));
 brief.append(finished);
 const buttons=el("div",null,"perf-brief-actions");
 const open=el("a","Open the correct customer or project records","perf-button primary");
 open.href=/^\/crm\/(?:customers|proposals|communications|performance)\/$/.test(item.where)?item.where:"/crm/customers/";
 buttons.append(open);
 const copy=el("button","Copy full instructions","perf-button");
 copy.type="button";
 copy.addEventListener("click",async()=>{
  const text=[
   "Business action: "+item.title,
   ...[["Who",item.who],["What",item.what],["Where",item.where],["When",item.when],["Why",item.why]].map(([x,y])=>x+": "+y),
   "How:",...item.how.map((s,i)=>(i+1)+". "+s),
   "Finished when: "+item.finished,
   "Not completed: This performance view prepares advice only."
  ].join("\n");
  try{await navigator.clipboard.writeText(text);copy.textContent="Instructions copied";}
  catch{copy.textContent="Copy unavailable — use the instructions above";}
 });
 buttons.append(copy);brief.append(buttons,el("p","This recommendation does not contact anyone, update a record or verify any external payment.","perf-hint"));
 brief.hidden=false;
 brief.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function renderActions(view){
 actions.replaceChildren();
 for(const item of view.recommendations){
  const button=el("button",null,"perf-action");
  button.type="button";
  button.append(el("strong",item.title),el("span",item.why));
  button.addEventListener("click",()=>choose(item));
  actions.append(button);
 }
 brief.hidden=true;
}
async function read(path){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(response.status===401)throw Error("Owner sign-in required");
 if(response.redirected||!(response.headers.get("content-type")||"").toLowerCase().includes("application/json"))
  throw Error("A required record could not be checked.");
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error||"A business record source is unavailable.");
 return body;
}
async function load(){
 if(!root)return;
 const number=++readId;
 get("perf-refresh").disabled=true;status.textContent="Reading recorded sales, customer and commission information…";
 const result=await Promise.allSettled([
  read("/api/crm/business-performance"),
  read("/api/crm/today-summary"),
  read("/api/crm/assessment-activation")
 ]);
 if(number!==readId)return;
 get("perf-refresh").disabled=false;
 const [p,t,a]=result.map(x=>x.status==="fulfilled"?x.value:null);
 const view=businessPerformanceView(p,t,a);current=view;
 notices.replaceChildren();
 for(const note of view.issues)notices.append(el("p",note));
 if(result.some(x=>x.status==="rejected"&&/sign-in/i.test(String(x.reason)))){
  const link=el("a","Sign in to the owner workspace","perf-button");
  link.href="/api/crm/owner-session?return=%2Fcrm%2Fperformance%2F";
  notices.append(link);
 }
 renderCards(view);
 chart(weekly,view.weekly.map(x=>({label:x.label,value:x.count,source:null})),"Enquiry trend has not been verified.");
 chart(pipeline,view.pipeline,"Proposal and installation records could not be checked.");
 get("perf-trend").textContent=view.trend||"There is not enough verified data to describe a trend.";
 buildFinance(view);renderActions(view);
 get("perf-sources").textContent="Last checked: "+view.observed_at+". "+
  view.trust_note+" This dashboard reads saved owner-only records and displays no unverified customer claims or bank-certified income.";
 status.textContent=(view.verified?"Saved CRM business figures checked.":"Some current business figures could not be checked.")+
  " No emails, payments or customer records were changed.";
}
get("perf-refresh")?.addEventListener("click",()=>void load());
if(root)void load();
