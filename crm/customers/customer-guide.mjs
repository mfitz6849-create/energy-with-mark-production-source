import {customerGuide,customerListOrder} from "./customer-guide-policy.mjs?v=20261106-guided-work2";
import {energyReviewFromBrief} from "./customer-energy-review.mjs";
import {openOwnerDraft} from "../assessment-draft.mjs";
import {draftEligibilityFromBrief,draftItemFromBrief,evidenceStages} from "./customer-draft-prep.mjs";
import {checkedBillSummary} from "./customer-checked-bill.mjs";
import {checkedSourceNote,missingCheckNote,appendOwnerNote} from "./customer-draft-notes.mjs";
import {formalReportSummary} from "./customer-formal-status.mjs";

const root=document.querySelector("#customer-list");
const status=document.querySelector("#customer-guide-status");
const listStatus=document.querySelector("#customer-list-status");
const warning=document.querySelector("#customer-source-warning");
const search=document.querySelector("#customer-find");
const filter=document.querySelector("#customer-filter");
const detail=document.querySelector("#customer-detail");
let guides=[],selected=null,partial=false,sourceAvailable=false;
let energyReviewRequestVersion=0;
let currentEnergyBrief=null;
let formalStatusVersion=0;
let currentAnnualCandidate=null;
const node=(tag,value,cls)=>{
 const e=document.createElement(tag);
 if(value!==null&&value!==undefined)e.textContent=String(value);
 if(cls)e.className=cls;
 return e;
};
function field(container,title,value){
 const row=node("div");
 row.append(node("dt",title),node("dd",value));
 container.append(row);
}
const friendlyTime=value=>{
 if(value===null||!Number.isFinite(value))return "No verified date";
 return new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}).format(new Date(value))+" Melbourne";
};
async function request(path){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 const contentType=response.headers.get("content-type")||"";
 if(response.status===401)throw Error("Owner sign-in required.");
 if(response.redirected||!contentType.includes("application/json"))throw Error("The owner record could not be verified.");
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error||"Customer records are unavailable.");
 return body;
}
function summaryText(g){
 return g.reference+" · "+g.property+" · "+g.contact_flag;
}
function selectedHeader(g){
 document.querySelector("#customer-detail-title").textContent=g.name;
 document.querySelector("#customer-reference").textContent=g.reference;
 document.querySelector("#customer-summary").textContent=summaryText(g);
 const badge=document.querySelector("#customer-status-label");
 badge.textContent=g.status;
 badge.className="customer-status"+(g.hold||g.identity?" hold":"");
}
// One owner-facing next step. All customer actions still happen in the guarded record.
function showNextAction(g){
 const due=document.querySelector("#customer-quick-time");
 const contact=document.querySelector("#customer-quick-contact");
 const button=document.querySelector("#customer-quick-open");
 const text=document.querySelector("#customer-quick-text");
 const why=document.querySelector("#customer-quick-why");
 text.textContent=g.action.what;
 why.textContent=g.action.why;
 due.textContent=g.action.when;
 document.querySelector("#customer-quick-stage").textContent=g.progress_verified?
  "Assessment progress: "+g.progress:
  "Assessment progress not confirmed — open the saved record to check.";
 const restricted=g.hold||g.identity||g.closed;
 contact.textContent=restricted?
  (g.hold?"Do not contact this customer while the saved hold applies.":
   g.identity?"Confirm identity and the right property before any customer contact.":
   "Closed customer record — review history without restarting marketing."):
  "Use the original record to check the customer's contact preferences and consent before any message.";
 contact.className="customer-quick-contact"+(restricted?" restricted":"");
 button.href=/(?:assess|electricity|bill|energy)/i.test(String(g.action?.what||""))
    ?"/crm/job/?enquiry="+encodeURIComponent(g.id)
    :g.saved_action&&g.opportunity_id&&!restricted
      ?"/crm/work/?job="+encodeURIComponent("customer:"+g.opportunity_id)
      :g.original_href;
 button.textContent=restricted?"Review original customer record":"Open this customer's next task";
 document.querySelector("#customer-more-details").open=false;
}
function assessmentJourney(g){
 const journey=document.querySelector("#customer-journey");
 journey.replaceChildren();
 const steps=[
  ["Enquiry",true],
  ["Bill received",g.bill_count>0],
  ["Figures checked",g.assessment_facts_checked],
  ["PDF returned",g.assessment_report_returned],
  ["Sent confirmed",g.assessment_sent_confirmed],
  ["Follow-up recorded",g.assessment_key==="follow_up_planned"&&g.assessment_sent_confirmed]
 ];
 for(const [name,recorded] of steps){
  const box=node("div",(recorded?"✓ ":"? ")+name,recorded?"recorded":"unverified");
  box.title=recorded?"Recorded in accessible CRM evidence":"Not confirmed by the evidence available to this guide";
  journey.append(box);
 }
}
function guidePanel(g){
 selected=g;
 energyReviewRequestVersion++;
 formalStatusVersion++;
 document.querySelector("#customer-formal-status").textContent="Choose Review saved energy details to check this customer’s formal report.";
 document.querySelector("#customer-formal-status").className="customer-formal-status";
 document.querySelector("#customer-formal-explanation").textContent="";
 document.querySelector("#customer-formal-steps").replaceChildren();
 currentEnergyBrief=null;
 currentAnnualCandidate=null;
 document.querySelector("#customer-annual-transfer").hidden=true;
 document.querySelector("#customer-annual-confirm").checked=false;
 document.querySelector("#customer-annual-status").textContent="Nothing copied. The draft still needs your assumptions and approval.";
 document.querySelector("#customer-draft-panel").hidden=true;
 document.querySelector("#customer-draft-panel").open=false;
 document.querySelector("#customer-draft-form").reset();
 document.querySelector("#customer-draft-status").textContent="Nothing is saved or sent. A new draft tab opens only after you press Create.";
 document.querySelector("#customer-draft-helper-status").textContent="The notes are optional. You must still enter and confirm your own assessment figures.";
 document.querySelector("#customer-energy-results").hidden=true;
 document.querySelector("#customer-energy-load").disabled=false;
 document.querySelector("#customer-energy-load").textContent="Review saved energy details";
 document.querySelector("#customer-energy-status").textContent="Choose Review saved energy details to inspect the saved evidence for this customer.";
 detail.hidden=false;
 selectedHeader(g);
 showNextAction(g);
 const facts=document.querySelector("#customer-facts");
 facts.replaceChildren();
 for(const [label,value] of [
  ["Property",g.property],["Interest",g.interest],["Contact",g.contact_preference],
  ["Contact status",g.contact_flag],["Bills received",String(g.bill_count)+" files"],
  ["Saved stage",g.customer_stage],["Email",g.email],["Phone",g.phone]
 ])field(facts,label,value);
 document.querySelector("#customer-assessment-stage").textContent=g.progress;
 document.querySelector("#customer-assessment-next").textContent=g.progress_details;
 assessmentJourney(g);
 const report=document.querySelector("#customer-who-what");
 report.replaceChildren();
 const a=g.action;
 for(const [label,value] of [
  ["Who",a.who],["What",a.what],["Where",a.where],
  ["When",a.when],["Why",a.why]
 ])field(report,label,value);
 const steps=document.querySelector("#customer-steps");
 steps.replaceChildren();
 for(const s of a.how)steps.append(node("li",s));
 const questions=document.querySelector("#customer-questions");
 questions.replaceChildren();
 for(const q of a.questions)questions.append(node("li",q));
 document.querySelector("#customer-finished").textContent=a.finished_when;
 const activity=document.querySelector("#customer-activity");
 activity.replaceChildren();
 if(!g.recorded_events.length)activity.append(node("li","No recent activity was returned in the checked CRM records. This does not prove that nothing happened."));
 else for(const event of g.recorded_events){
  activity.append(node("li",friendlyTime(event.occurred_at)+" — "+event.summary));
 }
 const directProposal=document.querySelector("#customer-proposal");
 if(directProposal)directProposal.href=g.proposal_href;
 const existingMailLink=document.querySelector("#customer-communications");
 if(existingMailLink)existingMailLink.href="/crm/communications/?focus_enquiry="+encodeURIComponent(g.id);
 const original=document.querySelector("#customer-original");
 original.href=g.original_href;
 document.querySelector("#customer-formal-open").href="/crm/job/?enquiry="+encodeURIComponent(g.id);
 original.textContent="Open "+g.name+"'s original customer work and forms";
 for(const b of root.querySelectorAll("button[data-enquiry-id]")){
  b.setAttribute("aria-pressed",String(b.dataset.enquiryId===g.id));
 }
 // This is only an authenticated, read-only evidence check. It never starts AI handoff,
 // prepares a report, or sends a message. Source and customer identity are rechecked.
 queueMicrotask(()=>{
  if(selected?.id===g.id)document.querySelector("#customer-energy-load")?.click();
 });
}
function filtered(){
 const term=search.value.trim().toLocaleLowerCase("en-AU");
 return guides.filter(g=>{
  if(filter.value==="closed"&&!g.closed)return false;
  if(filter.value==="open"&&g.closed)return false;
  // A newly received enquiry with no saved follow-up still needs triage.
  // Exclude only genuinely scheduled future customer commitments from "Need my attention".
  if(filter.value==="attention"&&(g.closed||(g.saved_action&&g.due_ms!==null&&!g.overdue&&!g.hold&&!g.identity)))return false;
  return [g.name,g.reference,g.property,g.interest].some(x=>String(x).toLocaleLowerCase("en-AU").includes(term));
 });
}
function renderList(){
 if(!root)return;
 root.replaceChildren();
 const displayed=filtered();
 listStatus.textContent=displayed.length+" customer records shown"+(partial?" (the newest 200; older records may not appear).":".")+" This is a saved-record view, not a count of every customer or a verified pipeline total.";
 if(!displayed.length){
  root.append(node("p",guides.length?"No customers match this filter. Try All current customers.":"No customer enquiries were returned by the owner source. This is not a statement about historical archived customers.","customer-secondary"));
  return;
 }
 for(const g of displayed){
  const b=node("button",null,"customer-list-item");
  b.type="button";
  b.dataset.enquiryId=g.id;
  b.setAttribute("aria-pressed",String(selected?.id===g.id));
  const desc=node("div");
  desc.append(node("strong",g.name),node("small",g.reference+" · "+g.property));
  b.append(desc,node("span",g.status,"customer-status"+(g.hold||g.identity?" hold":"")));
  b.addEventListener("click",()=>{
   guidePanel(g);
   history.replaceState(null,"","/crm/customers/?focus_enquiry="+encodeURIComponent(g.id));
   detail.scrollIntoView({behavior:"smooth",block:"start"});
   renderList();
  });
  root.append(b);
 }
}
function textBrief(g){
 const a=g.action;
 return [
  g.name+" — "+g.reference,
  "Customer property: "+g.property,
  "Recorded status: "+g.status,
  "Assessment evidence: "+g.progress+" — "+g.progress_details,
  ...[["Who",a.who],["What",a.what],["Where",a.where],["When",a.when],["Why",a.why]].map(([k,v])=>k+": "+v),
  "How:",...a.how.map((s,i)=>(i+1)+". "+s),
  "Questions to ask or verify:",...a.questions.map((s,i)=>(i+1)+". "+s),
  "Finished when: "+a.finished_when,
  "Contact rule: "+g.contact_flag,
  "Status: Instructions only; no action was performed by this guide."
 ].join("\n");
}

// Owner-only read check on the existing formal report endpoint. No approvals,
// queue mutations, saves, external sharing or customer email are triggered.
async function refreshFormalReportStatus(enquiryId){
 const version=++formalStatusVersion;
 const title=document.querySelector("#customer-formal-status");
 const detail=document.querySelector("#customer-formal-explanation");
 const steps=document.querySelector("#customer-formal-steps");
 const button=document.querySelector("#customer-formal-refresh");
 title.textContent="Checking the latest formal report and delivery evidence…";
 title.className="customer-formal-status";
 detail.textContent="";steps.replaceChildren();
 button.disabled=true;
 try{
  const result=await request("/api/crm/assessment-report?enquiry_id="+encodeURIComponent(enquiryId));
  if(version!==formalStatusVersion||selected?.id!==enquiryId)return;
  const summary=formalReportSummary(result);
  title.textContent=summary.title;
  title.className="customer-formal-status "+summary.kind;
  detail.textContent=summary.description+(summary.count>1?" There are "+summary.count+" returned report versions; this describes the newest.":"");
  for(const next of summary.actions)steps.append(node("li",next));
 }catch{
  if(version!==formalStatusVersion||selected?.id!==enquiryId)return;
  title.textContent="Formal report status unavailable";
  title.className="customer-formal-status hold";
  detail.textContent="The protected CRM report record could not be read. Do not assume that no report exists or that delivery succeeded.";
  steps.replaceChildren();
  steps.append(node("li","Open the customer's original CRM record to check the PDF, approval and Lark delivery evidence."));
 }finally{
  if(version===formalStatusVersion&&selected?.id===enquiryId)button.disabled=false;
 }
}
document.querySelector("#customer-formal-refresh").addEventListener("click",()=>{
 if(selected&&currentEnergyBrief?.record?.enquiry_id===selected.id)void refreshFormalReportStatus(selected.id);
});

// This button calls an already owner-protected, read-only assessment-brief endpoint.
// Never use handoff=chatgpt here: that separate route requires express customer permission
// and records a formal handoff event. This panel must never change records or send emails.
document.querySelector("#customer-energy-load").addEventListener("click",async()=>{
 if(!selected)return;
 const enquiryId=selected.id, requestVersion=++energyReviewRequestVersion;
 const button=document.querySelector("#customer-energy-load");
 const state=document.querySelector("#customer-energy-status");
 const results=document.querySelector("#customer-energy-results");
 button.disabled=true;button.textContent="Reading saved details…";results.hidden=true;
 formalStatusVersion++;
 currentEnergyBrief=null;currentAnnualCandidate=null;
 document.querySelector("#customer-annual-transfer").hidden=true;
 document.querySelector("#customer-draft-panel").hidden=true;
 state.textContent="Checking customer-entered figures and recorded bill evidence…";
 try{
  const brief=await request("/api/crm/assessment-brief?enquiry="+encodeURIComponent(enquiryId));
  if(requestVersion!==energyReviewRequestVersion || selected?.id!==enquiryId)return;
  if(brief.schema!=="ewm-assessment-evidence-brief/v1"||brief.record?.enquiry_id!==enquiryId)throw Error("This evidence could not be matched safely to the selected customer.");
  const review=energyReviewFromBrief(brief);
  currentEnergyBrief=brief;
  const inputList=document.querySelector("#customer-energy-inputs");
  inputList.replaceChildren();
  for(const entry of review.inputs)field(inputList,entry.label,entry.value);
  const questionList=document.querySelector("#customer-energy-questions");
  questionList.replaceChildren();
  for(const question of review.questions)questionList.append(node("li",question));
  document.querySelector("#customer-energy-evidence").textContent=review.evidence;
  document.querySelector("#customer-energy-caution").textContent=review.caution;
  const stages=evidenceStages(brief);
  for(const [name,label] of [["bill","bill"],["review","review"],["input","input"]]){
   const indicator=document.querySelector("#customer-energy-indicator-"+name);
   indicator.textContent=stages[label].text;
   indicator.className=stages[label].recorded?"recorded":"missing";
  }
  const checked=checkedBillSummary(brief);
  const checkedRoot=document.querySelector("#customer-checked-bills-content");
  checkedRoot.replaceChildren();
  for(const group of checked.groups){
   const block=node("section",null,"customer-checked-bill");
   block.append(node("strong",group.filename,"customer-checked-name"));
   const dl=node("dl",null,"customer-facts");
   for(const item of group.fields)field(dl,item.label,item.value);
   block.append(dl);checkedRoot.append(block);
  }
  if(!checked.groups.length)checkedRoot.append(node("p","No source-linked figures found. This is not proof that no bill exists.","customer-secondary"));
  document.querySelector("#customer-checked-bills-note").textContent=checked.note;
  currentAnnualCandidate=checked.candidate;
  document.querySelector("#customer-annual-confirm").checked=false;
  document.querySelector("#customer-annual-transfer").hidden=true;
  const eligibility=draftEligibilityFromBrief(brief);
  const draftPanel=document.querySelector("#customer-draft-panel");
  draftPanel.hidden=!eligibility.allowed;
  draftPanel.open=false;
  document.querySelector("#customer-annual-transfer").hidden=!(eligibility.allowed&&currentAnnualCandidate);
  document.querySelector("#customer-draft-gate").textContent=eligibility.reason;
  state.textContent=review.summary;
  results.hidden=false;
  button.textContent="Refresh energy details";
  void refreshFormalReportStatus(enquiryId);
 }catch(error){
  if(requestVersion!==energyReviewRequestVersion||selected?.id!==enquiryId)return;
  results.hidden=true;
  currentEnergyBrief=null;
  currentAnnualCandidate=null;
  document.querySelector("#customer-annual-transfer").hidden=true;
  document.querySelector("#customer-draft-panel").hidden=true;
  state.textContent=error instanceof Error?error.message:"Customer assessment evidence could not be verified.";
  button.textContent="Retry energy review";
 }finally{
  if(requestVersion===energyReviewRequestVersion&&selected?.id===enquiryId)button.disabled=false;
 }
});

document.querySelector("#customer-copy").addEventListener("click",async()=>{
 if(!selected)return;
 const b=document.querySelector("#customer-copy");
 try{
  await navigator.clipboard.writeText(textBrief(selected));
  b.textContent="Customer briefing copied";
 }catch{b.textContent="Copy unavailable — use the guide above";}
});


// Explicit human decision: transfer exact source values only for ONE 365/366-day bill.
// Never automatically annualise partial periods, import arbitrary calculator estimates,
// mark the owner's overall review as complete, or save anything to the CRM.
document.querySelector("#customer-annual-use").addEventListener("click",()=>{
 const status=document.querySelector("#customer-annual-status");
 const candidate=currentAnnualCandidate,brief=currentEnergyBrief;
 const allowed=brief&&selected&&brief.record?.enquiry_id===selected.id&&draftEligibilityFromBrief(brief).allowed;
 if(!allowed||!candidate){status.textContent="The checked annual figure is not available for this selected customer.";return;}
 if(!document.querySelector("#customer-annual-confirm").checked){
  status.textContent="Confirm that you checked the full-year bill, property and balance before copying.";
  return;
 }
 // Recheck the source fingerprint and amount at click-time against current evidence.
 const current=checkedBillSummary(brief).candidate;
 if(!current||current.source_hash!==candidate.source_hash||current.annual_bill_aud!==candidate.annual_bill_aud){
  status.textContent="The source evidence changed. Refresh the energy review before copying.";
  return;
 }
 const form=document.querySelector("#customer-draft-form");
 form.elements.namedItem("annual_bill_aud").value=current.annual_bill_aud;
 if(current.annual_usage_kwh)form.elements.namedItem("annual_usage_kwh").value=current.annual_usage_kwh;
 status.textContent="Checked annual bill amount"+(current.annual_usage_kwh?" and usage":"")+" copied into this draft form. You must still review the figures, enter your own estimated savings and costs, and confirm all report assumptions. Nothing was saved or sent.";
 document.querySelector("#customer-draft-panel").open=true;
});

// Optional notes use only the selected, consented, owner-protected evidence.
for(const [buttonId,fieldName,producer] of [
 ["customer-draft-use-source","evidence_note",checkedSourceNote],
 ["customer-draft-use-questions","assumptions",missingCheckNote]
]){
 document.querySelector("#"+buttonId).addEventListener("click",()=>{
  const status=document.querySelector("#customer-draft-helper-status");
  const brief=currentEnergyBrief;
  if(!selected||!brief||brief.record?.enquiry_id!==selected.id||!draftEligibilityFromBrief(brief).allowed){
   status.textContent="Review the original customer record and permissions before using source notes.";return;
  }
  const area=document.querySelector("#customer-draft-form").elements.namedItem(fieldName);
  const text=producer(brief);
  if(!text){
   status.textContent=fieldName==="evidence_note"?"Checked notes cannot be combined safely across multiple or unmatched bills. Review the original sources and enter the note yourself.":"No outstanding-check notes are available for this case.";
   return;
  }
  const merged=appendOwnerNote(area.value,text);
  if(merged.ok){area.value=merged.value;area.focus();}
  status.textContent=merged.reason+" Savings, costs, system size, recommendation and the owner confirmation remain your responsibility.";
 });
}

// Existing private template: no network requests, persistence or customer sends.
// The current case and evidence eligibility are checked again on every click.
document.querySelector("#customer-draft-form").addEventListener("submit",event=>{
 event.preventDefault();
 const state=document.querySelector("#customer-draft-status");
 const brief=currentEnergyBrief;
 if(!selected||!brief||brief.record?.enquiry_id!==selected.id){
  state.textContent="The selected customer changed. Review this customer's saved energy details again before preparing a draft.";
  return;
 }
 const eligibility=draftEligibilityFromBrief(brief);
 if(!eligibility.allowed){state.textContent=eligibility.reason;return;}
 const form=document.querySelector("#customer-draft-form");
 if(!form.reportValidity())return;
 const values=new FormData(form);
 const input=Object.fromEntries([...values.entries()].filter(([name])=>name!=="owner_checked").map(([name,value])=>[name,String(value).trim()]));
 input.evidence="bill_reviewed";
 input.owner_checked=values.get("owner_checked")==="on";
 // A deliberately named, source-linked, internal printable draft is NOT an approved customer PDF.
 const item=draftItemFromBrief(brief);
 const result=openOwnerDraft(item,input,(...args)=>window.open(...args));
 state.textContent=result.ok
   ? "Internal draft opened in a separate tab for your review. Nothing was sent, approved or saved to the CRM."
   : (result.errors||["The internal draft could not be prepared."]).join(" ");
});

function setIssue(message){
 warning.replaceChildren();
 if(message)warning.append(node("p",message,"customer-warning"));
}
async function load(){
 status.textContent="Checking the latest owner records…";
 energyReviewRequestVersion++;formalStatusVersion++;currentEnergyBrief=null;currentAnnualCandidate=null;
 detail.hidden=true;selected=null;guides=[];setIssue("");root.replaceChildren();
 const focus=new URLSearchParams(location.search).get("focus_enquiry");
 if(focus!==null&&!/^[a-f0-9-]{36}$/i.test(focus)){
  setIssue("The requested customer reference is invalid; the customer list will be shown instead.");
 }
 try{
  const data=await request("/api/crm/enquiries");
  if(!Array.isArray(data.items))throw Error("The customer list was not returned.");
  let items=[...data.items];
  partial=items.length===200;
  // Focused read supports genuine older customers omitted from the capped list.
  if(focus&&/^[0-9a-f-]{36}$/i.test(focus)&&!items.some(item=>item.id===focus)){
   const specific=await request("/api/crm/enquiries?focus_enquiry="+encodeURIComponent(focus));
   if(specific.focused_found!==true||specific.items?.length!==1)throw Error("That exact customer record was not found.");
   items.unshift(specific.items[0]);
   setIssue("This older customer was loaded individually. Other older records are not included in this list.");
  }
  let cases=null;
  try{
   const assessment=await request("/api/crm/assessment-activation");
   cases=Array.isArray(assessment.cases)?new Map(assessment.cases.map(row=>[row.enquiry_id,row])):null;
  }catch{
   setIssue("Customer records are available, but assessment progress could not be independently checked. Please do not assume a report was never sent.");
  }
  sourceAvailable=cases!==null;
  guides=customerListOrder(items.map(row=>customerGuide(row,cases?.get(row.id)||null,sourceAvailable)).filter(Boolean));
  status.textContent="Customer records checked. Open the next action for the chosen customer; extra evidence is available under Details. No customer contact has occurred.";
  renderList();
  const wanted=guides.find(g=>g.id===focus);
  if(wanted){
   filter.value="all";
   guidePanel(wanted);renderList();
   detail.scrollIntoView({behavior:"smooth",block:"start"});
  }else if(guides.length){
   filter.value="attention";
   const shown=filtered();
   if(!shown.length)filter.value="open";
   renderList();
   // Do not silently open a different customer's record after an invalid focus.
   if(!focus){
    const first=filtered()[0];
    if(first)guidePanel(first);
   }
  }
 }catch(error){
  status.textContent="Customer records could not be verified.";
  const msg=error instanceof Error?error.message:"Customer data unavailable.";
  setIssue(msg);
  listStatus.textContent="No customer list can be confirmed until your owner session works.";
  if(/sign-in required/i.test(msg)){
   const link=node("a","Sign in to your owner account","customer-button");
   link.href="/api/crm/owner-session?return=%2Fcrm%2Fcustomers%2F";
   warning.append(link);
  }
 }
}
search.addEventListener("input",renderList);
filter.addEventListener("change",renderList);
document.querySelector("#customer-refresh").addEventListener("click",()=>void load());
void load();
