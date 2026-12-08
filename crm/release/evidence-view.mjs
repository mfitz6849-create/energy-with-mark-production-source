// Existing owner-only live Production evidence view. All requests are GET and read-only.
// It deliberately never certifies In Use/Operational from a database aggregate.
const byId=id=>document.getElementById(id);
const workflowListNode=byId("workflow-register");
const workflowFilterNode=byId("workflow-filter");
const workflowStatusNode=byId("workflow-register-status");
let currentWorkflowRegister=null;
function renderWorkflowRegister(data){
 workflowListNode.replaceChildren();
 if(!data||!Array.isArray(data.workflows)||data.workflows.length!==190||new Set(data.workflows.map(w=>w.id)).size!==190){
  workflowStatusNode.textContent="The complete 190-workflow owner register is unavailable. No workflow status has been certified.";
  return;
 }
 currentWorkflowRegister=data;
 const query=String(workflowFilterNode?.value||"").trim().toLowerCase();
 const selected=data.workflows.filter(w=>(w.id+" "+w.title+" "+w.area+" "+w.requirement).toLowerCase().includes(query));
 workflowStatusNode.textContent=selected.length+" of 190 approved workflows displayed. Individual acceptance stages remain unverified by this source index.";
 for(let section=1;section<=12;section++){
  const group=selected.filter(w=>w.section===section);
  if(!group.length)continue;
  const details=document.createElement("details");details.open=Boolean(query);
  details.append(make("summary","Section "+section+" — "+group.length+" workflow"+(group.length===1?"":"s")));
  const list=document.createElement("ol");
  for(const w of group){
   const li=document.createElement("li");
   li.append(make("strong",w.id+" — "+w.title));
   const paragraph=make("p",w.requirement);paragraph.className="crm-meta";li.append(paragraph);
   const foot=make("p","Ready / In Use / Operational: awaiting independently linked evidence. ");foot.className="crm-meta";
   const anchor=make("a","Open workflow area");anchor.href=w.entry;foot.append(anchor);li.append(foot);
   list.append(li);
  }
  details.append(list);workflowListNode.append(details);
 }
}
workflowFilterNode?.addEventListener("input",()=>{if(currentWorkflowRegister)renderWorkflowRegister(currentWorkflowRegister);});

const statusNode=byId("release-status");
const identityNode=byId("release-identity");
const countsNode=byId("release-counts");
const journeyNode=byId("release-journey");
const integrationNode=byId("release-integrations");
const sectionNode=byId("release-sections");
const gateNode=byId("release-gates");
const refresh=byId("release-refresh");
const canonicalHost="energywithmark.com.au";
const names=Object.freeze({
  enquiries:"Enquiries",
  assessment_reports:"Assessment report files",
  activity_events:"Internal activity events",
  assessment_delivery_queue:"Assessment delivery queue",
  assessment_delivery_receipts:"Assessment delivery receipts",
  proposal_documents:"Stored proposal PDFs",
  lark_mail_messages:"Synced Lark message records"
});
const sectionNames=[
  "1 — Public website and 60-second check",
  "2 — Detailed energy calculator and financial report",
  "3 — Free personal energy assessment",
  "4 — Assessment follow-ups and customer consultation",
  "5 — Class A OpenSolar proposal preparation and delivery",
  "6 — Proposal acceptance, payment and Class A handover",
  "7 — Installation completion, aftercare and referrals",
  "8 — Finding and qualifying new customers",
  "9 — Social content, video, approval and publishing",
  "10 — CRM, Today, Calendar and communications",
  "11 — Production infrastructure, security and reliability",
  "12 — Complete integration and operational acceptance"
];
const expectedMigrationCount=37;
let currentRead=0;
const make=(tag,value)=>{
 const element=document.createElement(tag);
 element.textContent=String(value);
 return element;
};
function showList(node,entries){
 node.replaceChildren();
 for(const entry of entries)node.append(make("li",entry));
}
function addPair(label,value){identityNode.append(make("dt",label),make("dd",value));}
function formatDate(value){
 if(typeof value!=="string"||!Number.isFinite(Date.parse(value)))return "Not established";
 return new Date(value).toLocaleString("en-AU",{
   timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"
 });
}
function number(value){
 return Number.isSafeInteger(value)&&value>=0?value:null;
}
function countLabel(value){
 const n=number(value);
 return n===null?"Unavailable":String(n)+" recorded";
}
async function read(url){
 const response=await fetch(url,{method:"GET",credentials:"same-origin",cache:"no-store",headers:{"accept":"application/json"}});
 const data=await response.json().catch(()=>null);
 if((!response.ok&&response.status!==206)||!data||typeof data!=="object")throw Error("Owner readback unavailable");
 return data;
}
function sourceResult(result){
 return result.status==="fulfilled"?result.value:null;
}
function renderEvidence(release,preflight,assessment,providers){
 identityNode.replaceChildren();
 const history=preflight?.observation?.history;
 const count=number(history?.applied_count);
 const schemaPassed=count===expectedMigrationCount&&
  preflight?.observation?.state==="history_observed_not_certified"&&
  history?.status==="expected_names_present"&&Array.isArray(history.pending_names)&&history.pending_names.length===0&&
  preflight?.post_migration_integrity?.state==="post_migration_checks_clear_release_tests_pending";
 const releaseTables=release?.counts?.tables;
 const readyText=schemaPassed
  ?expectedMigrationCount+"/"+expectedMigrationCount+" approved updates recorded; initial Production integrity checks passed. Customer and provider tests are still required."
  :count===null
    ?"Production database migration and integrity status not verified by this page."
    :count+" of "+expectedMigrationCount+" updates observed; do not assume the schema is ready.";
 addPair("Business system","https://energywithmark.com.au");
 addPair("Environment","Existing live Production only");
 addPair("Production database",readyText);
 addPair("Database evidence checked",formatDate(preflight?.checked_at));
 addPair("Customer record observation",formatDate(assessment?.observed_at));
 addPair("Technical release identity","Cloudflare deployment and live SHA must be independently verified; this database page cannot certify them.");
 const unavailable=[["database",preflight],["CRM totals",release],["customer journey",assessment],["integrations",providers]]
  .filter(([,value])=>!value).map(([name])=>name);
 statusNode.textContent=unavailable.length
  ?"Some Production evidence could not be read: "+unavailable.join(", ")+". No completion stage has been awarded."
  :schemaPassed
    ?"Production database checks passed. Full customer use and repeatable operation remain unverified until genuine evidence is recorded."
    :"Production readback loaded, but the database readiness gate is not cleared.";
 const counts=[];
 if(releaseTables){
  for(const [table,label] of Object.entries(names)){
   const row=releaseTables[table];
   counts.push(label+": "+(row?.status==="observed"?countLabel(number(row.count)):
    row?.status==="not_initialized"?"not yet initialized":"not verified"));
  }
 }else counts.push("CRM totals could not be verified with signed-owner access.");
 showList(countsNode,counts);
 const m=assessment?.counts;
 const journey=m?[
  "Enquiry records checked: "+countLabel(number(m.enquiries)),
  "Enquiries with bill files: "+countLabel(number(m.with_bills)),
  "Owner-reviewed bill figures: "+countLabel(number(m.checked)),
  "ChatGPT assessment briefs prepared: "+countLabel(number(m.handoffs)),
  "Non-fictional returned assessment PDFs: "+countLabel(number(m.returned)),
  "Assessment reports approved or queued: "+countLabel(number(m.approved_or_queued)),
  "Lark Sent confirmation recorded: "+countLabel(number(m.sent_confirmed)),
  "Follow-up planning recorded: "+countLabel(number(m.follow_up_planned))
 ]:[
  "The customer journey could not be read from the Production CRM.",
  "No real customer enquiry or delivery has been certified by this page."
 ];
 if(assessment?.truncated)journey.push("Limited view: only the most recent 200 enquiries are summarized.");
 if(assessment?.delivery_available===false)journey.push("Delivery tables are unavailable. Confirmed sends cannot be established.");
 showList(journeyNode,journey);
 const connections=Array.isArray(providers?.integrations)?providers.integrations:null;
 showList(integrationNode,connections?connections.map(item=>
  String(item.name||item.id||"Service")+": "+String(item.status_label||"Status unverified")
 ):["Current Lark, Calendar and publishing connection status could not be read."]);
 const sectionEvidence=[
  "Confirm a real visitor can complete the check and reach the next step; anonymous activity is not a lead.",
  "Check the detailed comparison and generated PDF against an actual supplied bill, not just a calculation test.",
  m?"Recorded assessments: "+countLabel(number(m.enquiries))+" enquiries, "+countLabel(number(m.with_bills))+" with bills. A genuine reviewed assessment is still needed.":"Assessment intake-to-report evidence unavailable.",
  m?"Lark Sent confirmations: "+countLabel(number(m.sent_confirmed))+"; follow-up plans: "+countLabel(number(m.follow_up_planned))+". Provider and repeatability checks remain.":"Follow-up and consultation evidence unavailable.",
  "An owner-approved OpenSolar draft, qualified Class A review and customer-delivery receipt still require independent provider evidence.",
  "Customer acceptance, deposit and qualified installer handover must be evidenced from the real provider and CRM.",
  "Installation completion, aftercare and referrals need real customer and installer evidence.",
  "Lawful contact basis, verified contact and actual responses/bookings must be checked; prospect counts alone do not qualify.",
  "A published post requires the actual platform receipt; a scheduled or approved draft is not a published result.",
  connections?"Integration records read: "+connections.length+" services. Check Lark, Calendar and owner actions individually.":"Lark/Calendar/CRM connection status unavailable.",
  schemaPassed?"Initial Production D1 checks clear ("+expectedMigrationCount+"/"+expectedMigrationCount+"). Live site checks, provider health and security still require validation.":"Production schema or integrity is not yet verified.",
  "No 190-workflow Operational certification. Complete one genuine customer journey and then measure repeatability."
 ];
 sectionNode.replaceChildren();
 for(let i=0;i<sectionNames.length;i++){
  const item=make("li","");
  item.append(make("strong",sectionNames[i]),document.createTextNode(" — "+sectionEvidence[i]));
  sectionNode.append(item);
 }
 showList(gateNode,[
  "Confirm the exact live-domain revision, secure owner sign-in and public enquiry response.",
  "Complete an eligible Production enquiry → secure bill upload → owner bill review → assessment PDF and approval.",
  "Verify Lark provider acceptance and Sent-folder evidence, then a recorded customer follow-up without duplicate sends.",
  "Verify a real Class A OpenSolar draft, qualified review and handover when a suitable customer proceeds.",
  "Verify Google Calendar booking, lawful prospect outreach and genuine social publishing against provider records.",
  "For each of the 190 approved workflows, record Ready, In Use and Operational only when its own acceptance evidence exists."
 ]);
}
async function load(){
 const readId=++currentRead;
 refresh.disabled=true;
 if(location.hostname.toLowerCase()!==canonicalHost){
  statusNode.textContent="This report is restricted to the live Production address. Open energywithmark.com.au/crm/release/.";
  refresh.disabled=false;
  return;
 }
 statusNode.textContent="Checking live Production records. No records are being changed…";
 const endpoints=[
  "/api/crm/release-evidence",
  "/api/crm/production-release-preflight",
  "/api/crm/assessment-activation",
  "/api/crm/integrations",
  "/api/crm/workflow-register"
 ];
 const observations=await Promise.allSettled(endpoints.map(read));
 if(readId!==currentRead)return;
 renderEvidence(...observations.slice(0,4).map(sourceResult));
 renderWorkflowRegister(sourceResult(observations[4]));
 refresh.disabled=false;
}
refresh?.addEventListener("click",()=>{void load();});
void load();
