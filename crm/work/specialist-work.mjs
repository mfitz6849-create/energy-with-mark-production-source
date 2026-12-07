// Focused specialist owner decisions. Existing authenticated APIs enforce source
// evidence, chronology, consent and idempotency. This page never sends on load.
import {buildProjectGuide} from "../proposals/project-guide-policy.mjs";

const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const make=(tag,text,cls)=>{
 const e=document.createElement(tag);
 if(text!==undefined)e.textContent=String(text);
 if(cls)e.className=cls;
 return e;
};
const btn=(text,callback,cls="primary")=>{
 const e=make("button",text,cls);e.type="button";
 e.addEventListener("click",callback);return e;
};
const anchor=(text,href,cls="secondary")=>{
 const e=make("a",text,cls);e.href=href;return e;
};
const labeled=(title,input)=>{const f=make("label",title,"field");f.append(input);return f;};
const field=(title,{type="text",required=true,placeholder="",value="",maxLength=240}={})=>{
 const i=type==="textarea"?make("textarea"):make("input");
 if(type!=="textarea")i.type=type;
 i.required=required;i.placeholder=placeholder;i.maxLength=maxLength;
 if(value)i.value=String(value);
 if(type==="textarea")i.rows=3;
 return {control:i,element:labeled(title,i)};
};
const pick=(title,items)=>{
 const select=make("select");select.required=true;
 select.append(new Option("Choose…",""));
 for(const [value,label] of items)select.add(new Option(label,value));
 return {control:select,element:labeled(title,select)};
};
const evidence=(container,title,description)=>{
 const block=make("section",undefined,"job-evidence");
 block.append(make("h2",title),make("p",description));container.append(block);return block;
};
const note=(container,message)=>container.append(make("p",message,"safety-notice"));
const actions=(container)=>{const x=make("div",undefined,"action");container.append(x);return x;};
const contactDecision=(source)=>source==="proposals"?"proposal":"project";
async function postAndVerify({endpoint,payload,fetchAgain,verify,feedback,done,button}){
 button.disabled=true;feedback("Saving this source-backed decision…");
 try{
  const response=await fetchAgain(endpoint,{method:"POST",body:JSON.stringify(payload)});
  if(response.ok!==true)throw Error(response.error||"The source did not confirm the update.");
  const current=await fetchAgain(verify.endpoint);
  if(!verify.check(current))
   throw Error("The write was accepted, but the matching saved record could not yet be verified. Do not submit again.");
  done("Saved and independently checked against the original CRM record. Continue to the next stage.");
 }catch(error){
  feedback(error instanceof Error?error.message:"Unable to verify saved evidence.",true);
  button.disabled=false;
 }
}
export async function renderProspectJob(job,{host,actionArea,request,feedback,finish}){
 const id=String(job.origin?.source_id||job.grouped_items?.[0]?.origin?.source_id||"");
 if(!ID.test(id)){
  evidence(host,"Exact prospect missing","This job has no verified prospect identifier. Do not release an arbitrary campaign.");
  feedback("The saved job does not identify one prospect.",true);return;
 }
 const record=await request("/api/crm/guided-prospect?prospect_id="+encodeURIComponent(id));
 if(record.prospect?.id!==id)throw Error("Prospect identity did not match the chosen job.");
 const p=record.prospect;
 evidence(host,p.organization_name||"Saved business",
   "Recipient: "+(p.contact_email||"Not available")+
   " · Contact basis: "+(p.contact_basis||"None")+" · Research stage: "+(p.status||"Unknown"));
 if(record.do_not_contact||record.suppressed_by_event||Number(p.contact_suppressed)===1){
  note(host,"Contact restricted. Nothing may be sent or released. The specialist agent must resolve the original legal evidence.");
  feedback("The recipient is restricted. The original suppression remains active.");return;
 }
 const drafts=(record.drafts||[]).filter(x=>x.eligible_for_owner_review===true);
 if(!drafts.length){
  evidence(host,"No approved send-ready decision","No held, first-contact draft with current owner-review evidence was found for this exact business.");
  feedback("The research agent must prepare a lawful draft. No email has been approved or sent.");
  return;
 }
 const d=drafts[0];
 evidence(host,"Exact draft to review","Subject: "+String(d.subject||"Missing")+
   " · Campaign status: "+String(d.campaign_status||"Unknown"));
 const message=make("section",undefined,"job-post-copy");
 message.append(make("h3","The exact email awaiting your decision"),
   make("p",String(d.body||"No body")));
 host.append(message);
 note(host,"Approving this draft releases it to an enabled Production Worker, which may email the business automatically. Approval is not proof of delivery. Verify the recipient, consent basis, suppression, relevance and actual message before releasing.");
 const ok=make("input");ok.type="checkbox";
 const check=labeled("I verified this exact recipient, lawful basis and message; I authorise its possible automatic sending.",ok);
 actionArea.append(check);
 const save=btn("Approve this exact outreach email",()=>void (async()=>{
  if(!ok.checked){feedback("Confirm the actual recipient and automatic-send consequence before approval.",true);return;}
  const body={action:"approve_prepared_draft",draft_id:d.id,expected_body_sha256:d.body_sha256,
    owner_acknowledges_possible_automatic_send:true};
  await postAndVerify({endpoint:"/api/crm/acquisition-workspace",payload:body,fetchAgain:request,
   verify:{endpoint:"/api/crm/guided-prospect?prospect_id="+encodeURIComponent(id),
    check:x=>x.prospect?.id===id&&(x.drafts||[]).some(v=>v.id===d.id&&v.status==="review_ready")},
   feedback,done:()=>finish("Draft approval was saved. The system may attempt a lawful email; no delivery is claimed without the Lark receipt."),button:save});
 })());
 actionArea.append(save);
 feedback("One draft. One explicit approval. No message is sent by opening this screen.");
}

function projectKeys(source){
 const x=source?.origin?.source_id||source?.origin?.id||"";
 return ID.test(String(x))?String(x):null;
}
function formWithSave(host,actionArea,request,feedback,finish,{title,fields,submit,verify,safety}){
 if(title)evidence(host,title,safety||"Use only checked, actual source records.");
 const form=make("form");
 const controls={};
 for(const [key,config] of Object.entries(fields)){
  const f=config.choices?pick(config.label,config.choices):field(config.label,config);
  controls[key]=f.control;form.append(f.element);
 }
 const acknowledge=make("input");acknowledge.type="checkbox";acknowledge.required=true;
 form.append(labeled("I checked this exact source record and the facts above are genuine.",acknowledge));
 const save=make("button",submit.label||"Save this verified milestone","primary");
 save.type="submit";form.append(save);
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  if(!acknowledge.checked){feedback("Confirm your actual source evidence first.",true);return;}
  const values=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,typeof v.value==="string"?v.value.trim():v.value]));
  const payload=submit.payload(values);
  if(!payload){feedback("The provider source information is incomplete. No record was changed.",true);return;}
  await postAndVerify({endpoint:submit.endpoint,payload,fetchAgain:request,
   verify:{endpoint:verify.endpoint,check:x=>verify.check(x,payload)},
   feedback,done:finish,button:save});
 });
 actionArea.append(form);
}
export const projectMilestoneFields=(action)=>{
 const base={
  evidence_reference:{label:"Verified provider reference (ClassA:ID, OpenSolar:ID, Bank:ID, Drive:ID or Lark:ID)",placeholder:"ClassA:EXACT_SOURCE_ID",maxLength:200}
 };
 if(["customer_acceptance_recorded","installation_date_recorded",
   "installation_outcome_confirmed","commission_payment_reconciled",
   "customer_handover_share_authorized_recorded","customer_handover_share_withdrawn_recorded"].includes(action)){
  base.event_date={label:"Actual source date (YYYY-MM-DD)",type:"date",required:action!=="commission_payment_reconciled"};
 }
 if(action==="customer_acceptance_recorded"){
  base.accepted_option={label:"Exact option accepted",maxLength:120};
  base.acceptance_method={label:"How the customer accepted",choices:[
   ["opensolar_online","OpenSolar acceptance"],["offline_signed","Signed document"],
   ["class_a_confirmation","Class A confirmation"]]};
 }
 if(action==="installer_handover_filed")
  base.drive_folder_url={label:"Actual verified Drive project-folder link",type:"url",placeholder:"https://drive.google.com/drive/folders/...",maxLength:500};
 if(action==="installation_outcome_confirmed"){
  base.outcome={label:"Actual installer outcome",choices:[
   ["completed","Completed"],["completed_with_issues","Completed with issues"],
   ["rescheduled","Rescheduled"],["not_installed","Not installed"],["uncertain","Unknown"]]};
  base.payment_request_status={label:"Class A final-payment request",choices:[
   ["issued","Issued"],["not_issued","Not issued"],["unsure","Not verified"],["not_applicable","Not applicable"]]};
 }
 if(action==="final_payment_request_recorded")
  base.payment_request_status={label:"Class A final-payment request",choices:[
   ["issued","Issued"],["not_issued","Not issued"],["unsure","Not verified"],["not_applicable","Not applicable"]]};
 if(action==="commission_payment_reconciled"){
  base.commission_eligibility={label:"Confirmed commission eligibility",choices:[
   ["eligible","Eligible"],["not_eligible","Not eligible"],["unconfirmed","Not confirmed"]]};
  base.commission_status={label:"Actual commission status",choices:[
   ["expected","Expected"],["invoice_issued","Invoice issued"],["received","Received"],
   ["not_yet_due","Not due"],["not_applicable","Not applicable"],["unknown","Unknown"]]};
  base.commission_amount_aud={label:"Commission amount (AUD, only if supported)",required:false,maxLength:24,placeholder:"e.g. 1250.00"};
 }
 return base;
};
export const actionByStage=(guide,ms)=>{
 const stage=guide.stage;
 if(stage==="confirmation")return "class_a_project_confirmed";
 if(stage==="sharing")return "customer_handover_share_authorized_recorded";
 if(stage==="handover")return "installer_handover_filed";
 if(stage==="installation_date")return "installation_date_recorded";
 if(stage==="installation")return "installation_outcome_confirmed";
 if(stage==="commission")return "commission_payment_reconciled";
 if(stage==="care")return "aftercare_owner_review_task_recorded";
 if(stage==="decision")return "customer_acceptance_recorded";
 if(stage==="payment"){
  const exact=Array.isArray(ms.milestones)?ms.milestones:[];
  const current=guide.versions?.[0];
  const relevant=exact.filter(x=>x.opensolar_project_id===current?.opensolar_project_id&&x.proposal_version===current?.proposal_version);
  return relevant.some(x=>x.action==="final_payment_request_recorded"&&x.payment_request_status==="issued")
   ?"final_customer_payment_reconciled":"final_payment_request_recorded";
 }
 return null;
};
function renderMilestone({guide,history,id,host,actionArea,request,feedback,finish}){
 const version=guide.versions?.[0];
 if(!version)return feedback("No exact saved proposal version is available.",true);
 const actionName=actionByStage(guide,history);
 if(!actionName)return false;
 const extra=projectMilestoneFields(actionName);
 const text=guide.title+" · "+guide.selected_version;
 const common=(values)=>({action:actionName,enquiry_id:id,
  opensolar_project_id:version.opensolar_project_id,
  proposal_version:version.proposal_version,
  owner_confirmed:true,...values});
 formWithSave(host,actionArea,request,feedback,finish,{
  title:text,fields:extra,
  safety:"Record only real Class A, customer, installation or bank evidence for this exact version. Nothing here charges a customer or emails anyone.",
  submit:{endpoint:"/api/crm/project-milestones",label:"Save verified "+guide.stage.replaceAll("_"," "),
   payload:common},
  verify:{endpoint:"/api/crm/project-milestones?enquiry_id="+encodeURIComponent(id),
   check:(v,p)=>v.ok===true&&(v.milestones||[]).some(x=>x.action===p.action&&
     x.opensolar_project_id===p.opensolar_project_id&&x.proposal_version===p.proposal_version)}
 });
 return true;
}
function renderDirection(id,host,actionArea,request,feedback,finish,readiness){
 formWithSave(host,actionArea,request,feedback,finish,{
  title:"Record what the customer actually asked for",
  safety:"A customer direction must come from a real call or a linked email. This records evidence, not a proposal send.",
  fields:{
   direction:{label:"Customer's decision",choices:[
    ["formal_proposal","Asked for a formal proposal"],["conditional_design","Asked for indicative design"],
    ["wait","Wants to wait"],["different_solution","Wants another option"],["declined","Declined"]]},
   channel:{label:"How they told you",choices:[["call","Phone call"],["email","Saved linked email"]]},
   source_reference:{label:"Call date/time or exact linked Lark message ID",maxLength:200},
   customer_words:{label:"What the customer actually said",type:"textarea",maxLength:600},
   owner_note:{label:"Your internal notes on the request",type:"textarea",maxLength:600}
  },
  submit:{endpoint:"/api/crm/proposal-readiness",label:"Save actual customer direction",
   payload:values=>({enquiry_id:id,...values,reminder_agreed:false,reminder_trigger:"",reminder_local_at:""})},
  verify:{endpoint:"/api/crm/proposal-readiness?enquiry="+encodeURIComponent(id),
   check:(v,p)=>v.enquiry_id===id&&v.direction?.direction===p.direction&&
     v.direction?.source_reference===p.source_reference}
 });
}
function renderCasePack(id,host,actionArea,request,feedback,onPrepared=()=>{}){
 const block=make("section",undefined,"job-evidence");
 block.append(make("h2","Prepare the current OpenSolar case pack"),
  make("p","The system checks the verified customer, assessment and proposal readiness, then gives you the exact source details to use in Class A OpenSolar."));
 host.append(block);
 const prepare=btn("Prepare and copy OpenSolar work instructions",()=>void (async()=>{
  prepare.disabled=true;feedback("Checking the exact proposal case pack…");
  try{
   const packet=await request("/api/crm/proposal-package?enquiry="+encodeURIComponent(id));
   if(packet.schema!=="energy-with-mark.opensolar-case-pack"||packet.case?.enquiry_id!==id||
    !/^[a-f0-9]{64}$/i.test(String(packet.work_handoff?.snapshot_fingerprint||""))||
    packet.work_handoff.mode!=="owner_started_work_task"||packet.work_handoff.work_task_created!==false)
    throw Error("The source pack was not confirmed for this exact customer.");
   const data=JSON.stringify(packet,null,2);
   onPrepared(packet);
   if(new TextEncoder().encode(data).length>120000)throw Error("The case pack is too large.");
   const file=URL.createObjectURL(new Blob([data],{type:"application/json"}));
   const a=make("a","Download verified case pack","secondary");
   a.href=file;a.download="ewm-opensolar-case-"+id+".json";
   actionArea.append(a);
   const prompt=String(packet.work_handoff.task_prompt||"");
   if(!prompt)throw Error("The case pack contained no preparation instructions.");
   try{await navigator.clipboard.writeText(prompt);
    feedback("Verified instructions copied. Open ChatGPT Work or OpenSolar, paste them, then record the real saved draft.");
   }catch{
    const textarea=make("textarea");textarea.readOnly=true;textarea.value=prompt;
    textarea.setAttribute("aria-label","Exact OpenSolar draft instructions");
    actionArea.append(textarea);textarea.select();
    feedback("Instructions prepared. Copy the selected text into your draft workflow.");
   }
   setTimeout(()=>URL.revokeObjectURL(file),30000);
  }catch(error){feedback(error instanceof Error?error.message:"The case pack cannot be prepared.",true);}
  finally{prepare.disabled=false;}
 })());
 actionArea.append(prepare);
 return true;
}


function renderEvidenceItem(id,readiness,host,actionArea,request,feedback,finish){
 const entries=Object.entries(readiness.evidence_keys||{});
 if(!entries.length){feedback("No source-backed evidence checklist is available.",true);return;}
 formWithSave(host,actionArea,request,feedback,finish,{
  title:"Check one missing proposal evidence item",
  safety:"Only mark Verified when you have personally checked the original source. Technical installer-only items remain with Class A.",
  fields:{
   evidence_key:{label:"Which source item?",choices:entries},
   status:{label:"What does the real evidence show?",choices:[
    ["verified","Verified against original"],["received_unverified","Received, not checked"],
    ["still_needed","Still needed"],["installer_only","Must be checked by installer"],
    ["not_required","Not needed for this actual project"]]},
   source_reference:{label:"Bill file, Lark message or installer document source",required:false,maxLength:200},
   owner_note:{label:"What did you check, and why?",type:"textarea",maxLength:800}
  },
  submit:{endpoint:"/api/crm/proposal-evidence",label:"Save this checked evidence item",
   payload:values=>({enquiry_id:id,...values})},
  verify:{endpoint:"/api/crm/proposal-readiness?enquiry="+encodeURIComponent(id),
   check:(v,p)=>v.enquiry_id===id&&(v.evidence||[]).some(x=>
     x.evidence_key===p.evidence_key&&x.status===p.status&&
     (x.source_reference||"")===(p.source_reference||""))}
 });
}
function renderDraftReceipt(id,host,actionArea,request,feedback,finish,getFingerprint){
 const details=make("details",undefined,"job-change");
 details.append(make("summary","Already saved a genuine OpenSolar draft? Record it here."));
 const fields={
  opensolar_project_id:{label:"Saved OpenSolar project ID",maxLength:120},
  proposal_version:{label:"Exact draft version",maxLength:80},
  proposal_url:{label:"Saved OpenSolar draft HTTPS link",type:"url",maxLength:500},
  source_reference:{label:"Where you personally checked the saved draft",maxLength:200},
  saved_at:{label:"Actual time the draft was saved (your local time)",type:"datetime-local",maxLength:40},
  exceptions:{label:"Unresolved design or pricing issues (if any)",type:"textarea",required:false,maxLength:1500}
 };
 const form=make("form"),controls={};
 for(const [key,options] of Object.entries(fields)){
  const f=field(options.label,options);controls[key]=f.control;form.append(f.element);
 }
 const agree=make("input");agree.type="checkbox";agree.required=true;
 form.append(labeled("I personally checked this exact saved OpenSolar draft, not just a proposed design.",agree));
 const save=make("button","Record this existing draft","primary");save.type="submit";form.append(save);
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  const fingerprint=getFingerprint();
  if(!/^[0-9a-f]{64}$/i.test(String(fingerprint||""))){
   feedback("First prepare the current case pack on this page, then record the matching real OpenSolar draft.",true);
   return;
  }
  const v=Object.fromEntries(Object.entries(controls).map(([key,el])=>[key,el.value.trim()]));
  const observed=new Date(v.saved_at);
  if(!Number.isFinite(observed.getTime())){feedback("Enter the actual OpenSolar save time.",true);return;}
  await postAndVerify({
   endpoint:"/api/crm/proposal-lifecycle",
   payload:{action:"draft_saved",enquiry_id:id,opensolar_project_id:v.opensolar_project_id,
    proposal_version:v.proposal_version,proposal_url:v.proposal_url,
    source_reference:v.source_reference,saved_at:observed.toISOString(),
    snapshot_fingerprint:fingerprint,exceptions:v.exceptions,owner_verified_draft:true},
   fetchAgain:request,feedback,
   verify:{endpoint:"/api/crm/proposal-lifecycle?enquiry="+encodeURIComponent(id),
    check:x=>(x.lifecycle||[]).some(d=>d.action==="draft_saved"&&
      d.opensolar_project_id===v.opensolar_project_id&&d.proposal_version===v.proposal_version)},
   done:finish,button:save});
 });
 details.append(form);actionArea.append(details);
}
function renderClassA(id,guide,host,actionArea,request,feedback,finish){
 const pkg=guide.versions?.[0];
 if(!pkg){feedback("The exact OpenSolar draft version is missing.",true);return;}
 evidence(host,"Check the actual qualified Class A review",
  "Use the named reviewer's real evidence for "+pkg.opensolar_project_id+" · "+pkg.proposal_version+".");
 const form=make("form"),controls={};
 for(const [key,opt] of Object.entries({
  qualified_reviewer_name:{label:"Qualified Class A reviewer’s name",maxLength:150},
  qualified_reviewer_role:{label:"Their actual technical role",maxLength:150},
  review_source_reference:{label:"Exact Class A design and price review source",maxLength:250},
  review_summary:{label:"What the reviewer really checked and concluded",type:"textarea",maxLength:1200},
  reviewed_at:{label:"Actual review completion time (your local time)",type:"datetime-local",maxLength:40}
 })){
  const f=field(opt.label,opt);controls[key]=f.control;form.append(f.element);
 }
 const checks=[
  ["technical_design_checked","System design was checked by the qualified reviewer"],
  ["electrical_and_network_checked","Electrical and network requirements were checked"],
  ["equipment_and_availability_checked","Equipment and availability were checked"],
  ["price_and_rebates_checked","Price and incentives were checked"]
 ];
 const tick={};
 for(const [key,title] of checks){
  const checkbox=make("input");checkbox.type="checkbox";checkbox.required=true;
  tick[key]=checkbox;form.append(labeled(title,checkbox));
 }
 const attest=make("input");attest.type="checkbox";attest.required=true;
 form.append(labeled("I saw genuine Class A review evidence. This is an owner-attested record, not independent provider API verification.",attest));
 const save=make("button","Record real Class A review","primary");save.type="submit";
 form.append(save);actionArea.append(form);
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  if(!attest.checked||checks.some(([k])=>!tick[k].checked)){
   feedback("Every required qualified review and its source must be confirmed.",true);return;
  }
  const v=Object.fromEntries(Object.entries(controls).map(([k,x])=>[k,x.value.trim()]));
  const when=new Date(v.reviewed_at);
  if(!Number.isFinite(when.getTime())){feedback("Choose the real Class A review date and time.",true);return;}
  await postAndVerify({endpoint:"/api/crm/proposal-lifecycle",fetchAgain:request,feedback,
   payload:{action:"installer_review_recorded",enquiry_id:id,
    opensolar_project_id:pkg.opensolar_project_id,proposal_version:pkg.proposal_version,
    ...v,reviewed_at:when.toISOString(),
    technical_design_checked:true,electrical_and_network_checked:true,
    equipment_and_availability_checked:true,price_and_rebates_checked:true,
    owner_attested_review:true},
   verify:{endpoint:"/api/crm/proposal-lifecycle?enquiry="+encodeURIComponent(id),
    check:x=>(x.lifecycle||[]).some(d=>d.action==="installer_review_recorded"&&
      d.opensolar_project_id===pkg.opensolar_project_id&&d.proposal_version===pkg.proposal_version)},
   done:finish,button:save});
 });
}
const b64=bytes=>{
 let value="";
 for(let i=0;i<bytes.length;i+=8192)
  value+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(value);
};
const sha256=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
 x=>x.toString(16).padStart(2,"0")).join("");
function renderApproval(id,guide,lifecycle,host,actionArea,request,feedback,finish){
 const pkg=guide.versions?.[0];
 if(!pkg){feedback("There is no checked OpenSolar project version.",true);return;}
 const draft=(lifecycle.lifecycle||[]).find(x=>x.action==="draft_saved"&&
  x.opensolar_project_id===pkg.opensolar_project_id&&x.proposal_version===pkg.proposal_version);
 evidence(host,"Approve the exact Class A–reviewed proposal",
  pkg.opensolar_project_id+" · "+pkg.proposal_version+" · Customer: "+
  String(lifecycle.recipient_email||"Not verified")+
  ". Saving approval does NOT email the customer.");
 const form=make("form"),controls={};
 for(const [key,opt] of Object.entries({
  proposal_url:{label:"Exact OpenSolar proposal link",type:"url",maxLength:500,value:draft?.proposal_url||""},
  valid_until:{label:"Proposal valid until",type:"date",maxLength:10},
  covering_subject:{label:"Covering email subject",maxLength:240},
  covering_message:{label:"Covering email — include link and explain no purchase obligation",type:"textarea",maxLength:3000}
 })){
  const f=field(opt.label,opt);controls[key]=f.control;form.append(f.element);
 }
 const file=make("input");file.type="file";file.accept=".pdf,application/pdf";file.required=true;
 form.append(labeled("Choose the exact reviewed Class A PDF",file));
 const attest=make("input");attest.type="checkbox";attest.required=true;
 form.append(labeled("I approve this exact PDF, recipient, price, incentives, terms and proposed covering email for later authorised delivery.",attest));
 const save=make("button","Save exact owner-approved proposal","primary");save.type="submit";
 form.append(save);actionArea.append(form);
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  const pdf=file.files?.[0];
  if(!pdf){feedback("Choose the exact saved PDF.",true);return;}
  if(pdf.size<100||pdf.size>1_400_000){feedback("The proposal PDF is outside the verified upload size range.",true);return;}
  save.disabled=true;feedback("Checking the exact PDF and customer delivery safeguards…");
  try{
   const bytes=new Uint8Array(await pdf.arrayBuffer());
   if(new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("The selected file is not a PDF.");
   const hash=await sha256(bytes);
   const v=Object.fromEntries(Object.entries(controls).map(([k,x])=>[k,x.value.trim()]));
   if(!v.covering_message.includes(v.proposal_url))throw Error("Include the exact OpenSolar link in the covering message.");
   if(!/(?:no purchase obligation|no obligation to proceed|does not create (?:a )?purchase obligation)/i.test(v.covering_message))
    throw Error("Explain in the email that the customer has no obligation to proceed.");
   if(lifecycle.contact_permitted!==true)throw Error("The current customer record does not permit contact.");
   const payload={action:"ready_to_send",enquiry_id:id,
    opensolar_project_id:pkg.opensolar_project_id,proposal_version:pkg.proposal_version,
    proposal_url:v.proposal_url,valid_until:v.valid_until,
    recipient_email:lifecycle.recipient_email,pdf_filename:pdf.name,
    pdf_sha256:hash,pdf_base64:b64(bytes),covering_subject:v.covering_subject,
    covering_message:v.covering_message,owner_authorized_delivery:true};
   const response=await request("/api/crm/proposal-lifecycle",{method:"POST",body:JSON.stringify(payload)});
   if(response.ok!==true)throw Error("The proposal was not confirmed by the CRM.");
   const verify=await request("/api/crm/proposal-lifecycle?enquiry="+encodeURIComponent(id));
   if(!(verify.lifecycle||[]).some(x=>x.action==="ready_to_send"&&x.opensolar_project_id===pkg.opensolar_project_id&&
    x.proposal_version===pkg.proposal_version&&x.pdf_sha256===hash))
     throw Error("The saved exact proposal was not independently read back. Do not upload a duplicate.");
   finish("The PDF and exact approval were saved. No customer message was sent; the next task is authenticated Lark delivery and receipt matching.");
  }catch(error){feedback(error instanceof Error?error.message:"The proposal was not approved.",true);save.disabled=false;}
 });
}
function renderDelivery(id,guide,lifecycle,host,actionArea,request,feedback,finish){
 const pkg=guide.versions?.[0];
 if(!pkg){feedback("No exact approved proposal was found.",true);return;}
 const ready=(lifecycle.lifecycle||[]).find(x=>x.action==="ready_to_send"&&
  x.opensolar_project_id===pkg.opensolar_project_id&&x.proposal_version===pkg.proposal_version);
 if(!ready){feedback("The matching approved proposal is unavailable.",true);return;}
 const msgs=(lifecycle.sent_messages||[]).filter(x=>x.message_id);
 evidence(host,"Verify proposal delivery from Lark Sent",
  "Only a real message from the authorised mailbox, with the exact PDF, recipient, subject and OpenSolar URL, can prove delivery.");
 if(!msgs.length){
  note(host,"No matching actual Lark Sent candidates are currently available. Do not mark the proposal sent or resend blindly.");
  actionArea.append(anchor("Open connected business email to deliver the approved exact proposal","/crm/communications/","primary"));
  feedback("The actual Sent-folder message must arrive before delivery can be confirmed.");return;
 }
 const select=pick("Choose the exact Lark Sent-folder message",msgs.map(x=>[String(x.message_id),
  String(x.subject||"No subject")+" · "+String(x.sent_at||"Date unavailable")]));
 actionArea.append(select.element);
 const attest=make("input");attest.type="checkbox";attest.required=true;
 actionArea.append(labeled("I checked this Sent message's exact PDF, recipient, link, subject and timing.",attest));
 const save=btn("Verify and record actual proposal delivery",()=>void (async()=>{
  if(!attest.checked||!select.control.value){feedback("Select and verify the exact Lark Sent message.",true);return;}
  const msg=select.control.value;
  await postAndVerify({endpoint:"/api/crm/proposal-lifecycle",fetchAgain:request,feedback,
   payload:{action:"sent_confirmed",enquiry_id:id,opensolar_project_id:pkg.opensolar_project_id,
    proposal_version:pkg.proposal_version,sent_message_id:msg,owner_verified_pdf_match:true},
   verify:{endpoint:"/api/crm/proposal-lifecycle?enquiry="+encodeURIComponent(id),
    check:x=>(x.lifecycle||[]).some(e=>e.action==="sent_confirmed"&&e.sent_message_id===msg&&
     e.opensolar_project_id===pkg.opensolar_project_id&&e.proposal_version===pkg.proposal_version)},
   done:finish,button:save});
 })());
 actionArea.append(save);
}


function renderIssue(id,guide,ms,host,actionArea,request,feedback,finish){
 const pkg=guide.versions?.[0];
 if(!pkg){feedback("The project version cannot be verified.",true);return;}
 const events=(ms.milestones||[]).filter(x=>x.opensolar_project_id===pkg.opensolar_project_id&&
   x.proposal_version===pkg.proposal_version);
 const resolved=new Set(events.filter(x=>x.action==="project_exception_resolved").map(x=>x.resolves_event_id));
 const open=events.filter(x=>["project_dispute_recorded","installer_issue_referred","project_variation_referred"].includes(x.action)&&!resolved.has(x.id));
 const names={
  project_dispute_recorded:"Customer or contract dispute",
  installer_issue_referred:"Installer or equipment issue",
  project_variation_referred:"Installation or price change"
 };
 if(!open.length){
  formWithSave(host,actionArea,request,feedback,finish,{
   title:"Record the actual installer problem",
   safety:"This is an internal referral, not proof of resolution. Qualified Class A installers handle technical, safety and warranty matters.",
   fields:projectMilestoneFields("installer_issue_referred"),
   submit:{endpoint:"/api/crm/project-milestones",label:"Record actual Class A issue",
    payload:values=>({action:"installer_issue_referred",enquiry_id:id,
     opensolar_project_id:pkg.opensolar_project_id,proposal_version:pkg.proposal_version,
     ...values,owner_confirmed:true})},
   verify:{endpoint:"/api/crm/project-milestones?enquiry_id="+encodeURIComponent(id),
    check:(v,p)=>v.ok===true&&(v.milestones||[]).some(x=>x.action==="installer_issue_referred"&&
     x.evidence_reference===p.evidence_reference&&x.opensolar_project_id===p.opensolar_project_id&&
     x.proposal_version===p.proposal_version)}
  });
  return;
 }
 const issue=pick("Which actual issue was resolved?",open.map(x=>[x.id,names[x.action]||x.title||"Project issue"]));
 const src=field("Exact Class A or customer resolution record",{placeholder:"ClassA:ACTUAL_ID",maxLength:200});
 actionArea.append(issue.element,src.element);
 const confirm=make("input");confirm.type="checkbox";
 actionArea.append(labeled("I checked that this exact issue was genuinely resolved.",confirm));
 const save=btn("Record verified issue resolution",()=>void (async()=>{
  if(!confirm.checked||!issue.control.value||!src.control.value.trim()){
   feedback("Choose the resolved issue and actual source evidence.",true);return;
  }
  const payload={action:"project_exception_resolved",enquiry_id:id,
   opensolar_project_id:pkg.opensolar_project_id,proposal_version:pkg.proposal_version,
   resolves_event_id:issue.control.value,evidence_reference:src.control.value.trim(),owner_confirmed:true};
  await postAndVerify({endpoint:"/api/crm/project-milestones",payload,fetchAgain:request,feedback,
   verify:{endpoint:"/api/crm/project-milestones?enquiry_id="+encodeURIComponent(id),
    check:x=>x.ok===true&&(x.milestones||[]).some(e=>e.action==="project_exception_resolved"&&
      e.resolves_event_id===payload.resolves_event_id&&e.evidence_reference===payload.evidence_reference)},
   done:finish,button:save});
 })());
 actionArea.append(save);
}
function setGuide(host,guide,projectId){
 const h=make("section",undefined,"job-evidence");
 h.append(make("h2",guide.title),
  make("p",guide.why||"Use real verified source records before advancing."));
 host.append(h);
 const steps=Array.isArray(guide.how)?guide.how.slice(0,4):[];
 if(steps.length){
  const ol=make("ol");ol.className="guided-checklist";
  for(const step of steps)ol.append(make("li",step));
  host.append(ol);
 }
 if(guide.selected_version)host.append(make("p","Project: "+guide.selected_version,"proof"));
 if(guide.verified!==true)note(host,"The source is incomplete. No approval, payment, installation or delivery can be claimed.");
}
export async function renderProjectJob(enquiryId,{host,actionArea,request,feedback,finish,source="proposals"}){
 if(!ID.test(String(enquiryId||"")))throw Error("Choose a saved enquiry first.");
 const id=String(enquiryId);
 const results=await Promise.all([
  request("/api/crm/proposal-readiness?enquiry="+encodeURIComponent(id)),
  request("/api/crm/proposal-lifecycle?enquiry="+encodeURIComponent(id)),
  request("/api/crm/project-milestones?enquiry_id="+encodeURIComponent(id))
 ]);
 const [readiness,lifecycle,milestones]=results;
 if(readiness.enquiry_id!==id||!Array.isArray(lifecycle.lifecycle)||milestones.ok!==true)
  throw Error("The protected proposal and project records did not agree on the exact enquiry.");
 const guide=buildProjectGuide(readiness,lifecycle,milestones);
 if(guide.verified!==true)throw Error("The project evidence is incomplete and no next stage can be chosen safely.");
 const step=source==="finance"&&guide.stage==="payment"?"payment":guide.stage;
 setGuide(host,guide,id);
 feedback("Current step: "+step.replaceAll("_"," ")+". Nothing was saved or sent when this page opened.");
 if(step==="hold"||step==="unknown"){
  note(host,"The saved customer record has a contact or source restriction. Do not bypass it.");
  return {stage:step,guide};
 }
 if(step==="readiness"){
  if(!readiness.current_assessment){
   note(host,"A completed assessment with a genuine Lark Sent receipt is required before formal OpenSolar work.");
   actionArea.append(anchor("Open this customer's assessment stage","/crm/job/?enquiry="+encodeURIComponent(id),"primary"));
   return {stage:step,guide};
  }
  if(!readiness.direction||!readiness.direction.direction){
   renderDirection(id,host,actionArea,request,feedback,finish,readiness);
  }else{
   renderEvidenceItem(id,readiness,host,actionArea,request,feedback,finish);
  }
  return {stage:step,guide};
 }
 if(step==="draft"){
  let fingerprint="";
  renderCasePack(id,host,actionArea,request,feedback,packet=>{
   fingerprint=String(packet.work_handoff.snapshot_fingerprint||"");
  });
  renderDraftReceipt(id,host,actionArea,request,feedback,finish,()=>fingerprint);
  return {stage:step,guide};
 }
 if(step==="classA"){renderClassA(id,guide,host,actionArea,request,feedback,finish);return {stage:step,guide};}
 if(step==="approval"){renderApproval(id,guide,lifecycle,host,actionArea,request,feedback,finish);return {stage:step,guide};}
 if(step==="delivery"){renderDelivery(id,guide,lifecycle,host,actionArea,request,feedback,finish);return {stage:step,guide};}
 if(step==="issue"){renderIssue(id,guide,milestones,host,actionArea,request,feedback,finish);return {stage:step,guide};}
 if(step==="expired"){
  note(host,"This approval is expired. A new source-backed Class A proposal version is required. Do not resend the old PDF.");
  actionArea.append(anchor("Open the current OpenSolar case pack","/crm/proposals/?enquiry="+encodeURIComponent(id),"secondary"));
  return {stage:step,guide};
 }
 if(step==="final"){
  host.append(make("p","All steps shown in the saved project guide have recorded evidence. This does not independently prove a paid commission, completed service outcome or satisfied customer.","job-success"));
  return {stage:step,guide};
 }
 if(!renderMilestone({guide,history:milestones,id,host,actionArea,request,feedback,finish})){
  feedback("The next verified project step is not yet available. Do not mark this task complete.",true);
 }
 return {stage:step,guide};
}

export async function renderSpecialistChooser(section,{host,actionArea,request,feedback}){
 const project=[5,6,7].includes(Number(section));
 const prospect=Number(section)===8;
 if(!project&&!prospect)return false;
 if(project){
  const data=await request("/api/crm/proposal-candidates");
  const items=(Array.isArray(data.items)?data.items:[]).filter(x=>ID.test(String(x.id)));
  if(!items.length){
   evidence(host,"No active recorded projects","No actual customer or OpenSolar project is currently available for this section.");
   feedback("An absent source record is not a completed workflow.");return true;
  }
  evidence(host,"Choose the exact customer","Start with one active saved customer. The next page will check their actual OpenSolar readiness, delivery, installation and payment evidence.");
  const choice=pick("Select the customer enquiry",items.map(x=>[x.id,
   (x.reference||"Enquiry")+" · "+(x.name||"Customer")+" · "+(x.stage||"Unverified stage")]));
  actionArea.append(choice.element);
  const next=btn("Open this one customer job",()=>{
   if(!ID.test(choice.control.value)){feedback("Choose an actual saved customer.",true);return;}
   location.assign("/crm/work/?section="+encodeURIComponent(String(section))+"&enquiry="+encodeURIComponent(choice.control.value));
  });
  actionArea.append(next);
  feedback("Only one customer is shown on the next page. No proposal or customer communication was generated.");
  return true;
 }
 if(prospect){
  const workspace=await request("/api/crm/acquisition-workspace");
  const held=(workspace.drafts||[]).filter(x=>x.status==="held"&&x.follow_up_number===0&&ID.test(String(x.prospect_id)));
  if(!held.length){
   evidence(host,"No verified owner-release candidate","The current research and draft window contains no held first-contact outreach decision for the owner.");
   feedback("Research and legal qualification remain the acquisition agents' work. No email was released.");return true;
  }
  evidence(host,"Choose a prepared business outreach decision",
    "Only first-contact held drafts appear. The recipient's legal eligibility is checked again before any explicit approval.");
  const select=pick("Select the actual prepared recipient",held.map(x=>[x.prospect_id,
    (x.organization_name||"Business")+" · "+(x.contact_email||"Email pending")]));
  actionArea.append(select.element);
  actionArea.append(btn("Review the exact unsent email",()=>{
   if(!ID.test(select.control.value)){feedback("Choose an existing prepared business first.",true);return;}
   location.assign("/crm/work/?section=8&prospect_id="+encodeURIComponent(select.control.value));
  }));
  feedback("No communication will be released merely by reviewing the draft.");
  return true;
 }
 return false;
}
