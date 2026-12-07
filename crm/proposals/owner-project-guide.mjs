import {buildProjectGuide} from "./project-guide-policy.mjs";

const root=document.querySelector("#owner-project-guide");
const message=document.querySelector("#project-guide-message");
const guide=document.querySelector("#project-guide-content");
const version=document.querySelector("#project-guide-version");
const refresh=document.querySelector("#project-guide-refresh");
const select=document.querySelector("#proposal-enquiry");
let advice=null,source=null,requestSequence=0;
const el=(tag,value,className)=>{
 const n=document.createElement(tag);
 if(value!==undefined&&value!==null)n.textContent=String(value);
 if(className)n.className=className;
 return n;
};
function addDefinition(parent,label,value){
 const row=el("div",null,"project-guide-row");
 row.append(el("dt",label),el("dd",value));
 parent.append(row);
}
async function read(path){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 const type=response.headers.get("content-type")||"";
 if(response.status===401)throw Error("Please sign in to your owner workspace.");
 if(response.redirected||!type.includes("application/json"))throw Error("A protected record could not be checked.");
 const value=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(value.error||"The selected project could not be checked.");
 return value;
}
function showTool(anchor){
 const details=document.querySelector("#proposal-workspace-tools");
 if(details)details.open=true;
 const area=document.querySelector(anchor);
 if(area)area.scrollIntoView({behavior:"smooth",block:"start"});
}
function progress(items){
 const list=el("div",null,"project-guide-progress");
 for(const step of items){
  const card=el("div",null,"project-guide-stage"+(step.confirmed?" verified":""));
  card.append(el("strong",(step.confirmed?"✓ ":"? ")+step.label),el("span",step.confirmed?"Recorded":"Not confirmed"));
  list.append(card);
 }
 return list;
}
function draw(){
 if(!source){guide.hidden=true;return;}
 advice=buildProjectGuide(source.readiness,source.lifecycle,source.milestones,{selectedKey:version.value||null});
 if(!advice.verified){guide.hidden=true;message.textContent=advice.reason;return;}
 guide.replaceChildren();
 const header=el("section",null,"project-guide-next");
 header.append(el("h3",advice.title));
 header.append(el("p",advice.why,"project-guide-why"));
 const current=el("p",advice.selected_version,"project-guide-current-version");
 current.prepend(document.createTextNode("Recorded proposal: "));
 header.append(current);
 if(advice.stage==="hold"||advice.stage==="issue"||advice.stage==="unknown"){
  header.append(el("p",advice.caution,"project-guide-warning"));
 }
 const button=el("button",{
  hold:"Review the customer restriction",
  unknown:"Check the source records",
  readiness:"See what is missing",
  draft:"Prepare the proposal draft",
  classA:"Record the qualified review",
  approval:"Review the proposal for approval",
  delivery:"Check and record proposal delivery",
  expired:"Review the proposal authorization",
  decision:"Record the customer decision or follow-up",
  sharing:"Review sharing permission",
  handover:"Prepare the installer handover",
  installation:"Record the installation outcome",
  issue:"Review the open issue",
  care:"Review customer aftercare",
  final:"Review ongoing customer care"
 }[advice.stage]||"Open the next project step","project-guide-button primary project-guide-next-button");
 button.type="button";
 button.addEventListener("click",()=>showTool(advice.anchor));
 header.append(button);
 header.append(el("p","This opens the relevant existing form. It does not approve, send or complete anything by itself.","project-guide-muted"));
 guide.append(header);
 const details=el("details",null,"project-guide-evidence");
 details.append(el("summary","See supporting facts, steps and checks"));
 details.append(progress(advice.progress));
 const dl=el("dl",null,"project-guide-definitions");
 for(const [key,value] of [["Who",advice.who],["What",advice.what],["Where",advice.where],["When",advice.when],["Why",advice.why]])addDefinition(dl,key,value);
 details.append(dl);
 details.append(el("h4","Exactly how to proceed"));
 const list=el("ol",null,"project-guide-steps");
 for(const item of advice.how)list.append(el("li",item));
 details.append(list);
 details.append(el("h4","Questions to verify"));
 const questions=el("ul",null,"project-guide-steps");
 for(const item of advice.questions)questions.append(el("li",item));
 details.append(questions);
 const finished=el("div",null,"project-guide-finish");
 finished.append(el("strong","How you will know this stage is finished"),el("p",advice.finished_when));
 details.append(finished);
 const copy=el("button","Copy my complete project brief","project-guide-button");
 copy.type="button";
 copy.addEventListener("click",async()=>{
  const text=[
   "Exact proposal: "+advice.selected_version,"Stage: "+advice.title,
   "Who: "+advice.who,"What: "+advice.what,"Where: "+advice.where,
   "When: "+advice.when,"Why: "+advice.why,
   "How:",...advice.how.map((v,i)=>(i+1)+". "+v),
   "Questions:",...advice.questions.map((v,i)=>(i+1)+". "+v),
   "Finished when: "+advice.finished_when,"Restriction: "+advice.caution,
   "This is only an internal guide. No customer action was taken."
  ].join("\n");
  try{await navigator.clipboard.writeText(text);copy.textContent="Brief copied";}
  catch{copy.textContent="Copy unavailable — use the instructions above";}
 });
 details.append(copy,el("p",advice.caution,"project-guide-muted"));
 guide.append(details);
 guide.hidden=false;
 message.textContent="Next action prepared from matching owner records. No customer contact or project change has occurred.";
}
function showVersions(){
 const prior=version.value;
 version.replaceChildren(new Option("Most recently recorded exact proposal version",""));
 if(!source)return;
 const d=buildProjectGuide(source.readiness,source.lifecycle,source.milestones);
 if(d.verified){
  for(const item of d.versions)version.add(new Option(item.opensolar_project_id+" · "+item.proposal_version,item.key));
  if([...version.options].some(x=>x.value===prior))version.value=prior;
 }
}
async function load(){
 const id=select?.value||"";
 const sequence=++requestSequence;
 source=null;advice=null;guide.hidden=true;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)){
  refresh.disabled=true;
  version.replaceChildren(new Option("Choose a customer first",""));
  message.textContent="Choose a customer enquiry to see a guided proposal, installation and aftercare plan.";
  return;
 }
 refresh.disabled=true;
 message.textContent="Checking the matching proposal and installation records…";
 const checks=await Promise.allSettled([
  read("/api/crm/proposal-readiness?enquiry="+encodeURIComponent(id)),
  read("/api/crm/proposal-lifecycle?enquiry="+encodeURIComponent(id)),
  read("/api/crm/project-milestones?enquiry_id="+encodeURIComponent(id))
 ]);
 if(sequence!==requestSequence||select.value!==id)return;
 refresh.disabled=false;
 const failed=checks.filter(x=>x.status==="rejected");
 if(failed.length){
  message.textContent="I cannot recommend the next project stage because "+failed.length+" source"+(failed.length===1?" is":"s are")+" unavailable. Open the existing records or sign in; do not treat unknown stages as finished.";
  const denied=failed.some(x=>/sign in/i.test(String(x.reason)));
  if(denied){
   const a=el("a","Sign in to the owner workspace","project-guide-button");
   a.href="/api/crm/owner-session?return=%2Fcrm%2Fproposals%2F";
   message.append(" ",a);
  }
  version.replaceChildren(new Option("Source unavailable",""));
  return;
 }
 const [readiness,lifecycle,milestones]=checks.map(x=>x.value);
 if(readiness.enquiry_id!==id||lifecycle.contact_permitted===undefined||milestones.ok!==true){
  message.textContent="The project sources did not match the selected customer or lacked required checks. Nothing has been marked finished.";
  return;
 }
 source={readiness,lifecycle,milestones};
 showVersions();draw();
}
select?.addEventListener("change",()=>void load());
document.addEventListener("ewm:proposal-enquiry-selected",event=>{
 if(select?.value&&select.value===event.detail?.enquiryId)void load();
});
refresh?.addEventListener("click",()=>void load());
version?.addEventListener("change",draw);
if(root)void load();
// A changed exact owner-form record does not automatically mark this guide complete.
// Refresh the readback after saving an action to see the newly recorded evidence.
