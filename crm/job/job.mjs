// The everyday owner experience: one evidence-backed assessment job per page.
// Existing protected APIs remain the only authority for record changes and delivery.
import {validEnquiryId,syntheticReference,assessmentJobStep} from "./job-policy.mjs";
import {buildAssessmentChatGptPrompt} from "../assessment-chatgpt-bridge.mjs";
import {resolveAssessmentReturnFiles} from "../assessment-return-package.mjs";
import {checkAssessmentReturnManifest} from "../assessment-return-preflight.mjs";
import {makeOwnerAssessmentReviewSummary} from "../assessment-owner-review.mjs";
import {verifyStoredAssessmentPdf} from "./pdf-check.mjs";
import {assessmentFollowUpEvidence} from "./delivery-evidence.mjs";

const $ = id => document.getElementById(id);
const enquiryId = new URLSearchParams(location.search).get("enquiry");
const node = (tag, text, style) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = String(text);
  if (style) element.className = style;
  return element;
};
const link = (text, href, style="secondary") => {
  const a = node("a",text,style);
  a.href=href;
  return a;
};
const button = (text, fn, style="primary") => {
  const b=node("button",text,style);
  b.type="button";
  b.addEventListener("click",fn);
  return b;
};
const explain = text => $("instructions").textContent=text;
function feedback(message="",error=false){
  $("status").textContent=message;
  $("status").classList.toggle("error",error);
}
function basic(title,subtitle,step,reference){
  $("title").textContent=title;
  explain(subtitle);
  $("progress").textContent=step;
  $("step-state").textContent="One job · one page";
  $("reference").textContent=reference||"Saved customer enquiry";
  $("job-content").replaceChildren();
}
async function request(path,options={}){
  const response=await fetch(path,{credentials:"same-origin",cache:"no-store",
    headers:options.body instanceof FormData?{accept:"application/json"}:
      {"accept":"application/json",...(options.body?{"content-type":"application/json"}:{})},
    ...options});
  const type=response.headers.get("content-type")||"";
  if(response.redirected||!type.includes("application/json"))
    throw Error("Your owner session could not be verified. Return to Today and sign in.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||"The saved customer records could not be checked.");
  return data;
}
let requestVersion=0;
let current=null;
const selectedCase=data=>(Array.isArray(data.cases)?data.cases:[])
  .find(row=>row.enquiry_id===enquiryId)||null;

async function load(){
  const version=++requestVersion;
  if(!validEnquiryId(enquiryId)){
    basic("Choose a customer job","This link does not identify a valid saved enquiry.","Job unavailable");
    feedback("Open the job again from Today. No customer information was changed.",true);
    return;
  }
  feedback("Checking the exact saved customer record…");
  const base="/api/crm/assessment-report?enquiry_id="+encodeURIComponent(enquiryId);
  try {
    const [activation,reportList]=await Promise.all([
      request("/api/crm/assessment-activation"),request(base)
    ]);
    if(version!==requestVersion)return;
    const caseRow=selectedCase(activation);
    const reports=Array.isArray(reportList.reports)?reportList.reports:[];
    if(!caseRow)throw Error("This exact enquiry is not in the verified assessment work list. Open it from Customers.");
    current={caseRow,reports};
    const step=assessmentJobStep(caseRow,reports);
    const target="/crm/job/?enquiry="+encodeURIComponent(enquiryId)+"&step="+step;
    if(location.pathname+location.search!==target)history.replaceState(null,"",target);
    await display(step,caseRow,reports,version);
  } catch(error){
    if(version!==requestVersion)return;
    basic("This job needs a check","The next stage cannot be chosen until the CRM confirms the saved evidence.","Job paused");
    feedback(error instanceof Error?error.message:"The saved job could not be checked.",true);
    $("job-content").append(link("Back to Today","/crm/today/"));
  }
}
function currentVersion(version){return version===requestVersion;}
function synthetic(caseRow){return syntheticReference(caseRow.reference);}
function showEvidenceMessage(caseRow){
  const p=node("p","Stage shown from the saved CRM evidence: "+String(caseRow.label||caseRow.key||"Not verified")+".","proof");
  $("job-content").append(p);
}
async function display(step,caseRow,reports,version){
  const host=$("job-content");
  const ref=String(caseRow.reference||"Saved enquiry");
  const isTest=synthetic(caseRow);
  const report=reports[0]||null;
  if(step==="review"&&report){
    basic("Review finished assessment","Read the saved PDF and its main findings. Make one decision when the report is suitable.","Step 3 of 3 · Review",ref);
    await showReview(report,isTest,version);
    return;
  }
  if(step==="delivery"){
    basic("Assessment approval and delivery","The CRM is tracking the report's authorised delivery. A saved approval is not proof that an email was sent.","Delivery status",ref);
    const receipt=assessmentFollowUpEvidence(report,isTest);
    host.append(node("p",receipt.reason,"waiting"));
    if(receipt.confirmed){
      host.append(node("p","Confirmed in Lark Sent: "+
        new Date(receipt.confirmedAt).toLocaleString("en-AU",{timeZone:"Australia/Melbourne",
          dateStyle:"medium",timeStyle:"short"})+".","proof"));
    }
    const actions=node("div",undefined,"action");
    actions.append(button("Check delivery status",()=>void load()));
    if(receipt.confirmed)actions.append(link("Continue to customer follow-up","/crm/communications/?focus_enquiry="+encodeURIComponent(enquiryId)));
    host.append(actions);
    showEvidenceMessage(caseRow);
    feedback(receipt.confirmed?"The matching report and dated Sent-folder confirmation were checked. Plan the next action from the real customer history.":
      "No matching Sent-folder receipt was confirmed. Nothing was sent or scheduled by viewing this page.");
    return;
  }
  if(step==="return"){
    basic("Save finished assessment","Select the completed assessment package from ChatGPT. The system will check it and save it for your review.","Step 2 of 3 · Save",ref);
    renderReturn(host);
    showEvidenceMessage(caseRow);
    feedback("No customer message will be sent by saving this report.");
    return;
  }
  if(step==="prepare"){
    basic("Create energy assessment","The checked energy figures are ready to copy into ChatGPT. ChatGPT will prepare the draft for you to review.","Step 1 of 3 · Create",ref);
    renderPrepare(host,isTest);
    showEvidenceMessage(caseRow);
    feedback("Preparing a brief is an internal step. No message will be sent to the customer.");
    return;
  }
  if(step==="bill"||step==="enquiry"){
    const bill=step==="bill";
    basic(bill?"Review the electricity bill":"Complete the customer enquiry",
      bill?"Before creating an assessment, check the important figures against the original bill.":
      "The source evidence is not yet sufficient to prepare a bill-backed assessment.",
      bill?"Evidence · Bill review":"Evidence · Enquiry",ref);
    const box=node("section",undefined,"step");
    box.append(node("strong",bill?"What to do":"What is needed"),
      node("p",bill?"Open this customer's bill, compare the recorded numbers with its pages, and record only what you can verify.":
        "Confirm the correct customer, their property and any bill or energy information actually supplied."));
    host.append(box);
    const actions=node("div",undefined,"action");
    actions.append(link(bill?"Open saved bill review":"Open customer evidence",
      "/crm/customers/?focus_enquiry="+encodeURIComponent(enquiryId),"primary"));
    host.append(actions);
    showEvidenceMessage(caseRow);
    feedback("This evidence step is not complete. Do not make up missing figures.");
    return;
  }
  basic("Check the saved assessment","The CRM does not yet provide enough verified information to select the next step.","Job needs attention",ref);
  showEvidenceMessage(caseRow);
  host.append(button("Check again",()=>void load()));
  feedback("No completion was recorded.",true);
}
function renderPrepare(host,isTest){
  const box=node("div",undefined,"step");
  box.append(node("strong","What you do"),
    node("p","1. Copy the prepared brief. 2. Paste it into ChatGPT and ask for the assessment ZIP. 3. Return here when the ZIP is finished."));
  if(isTest)box.append(node("p","This is a synthetic test enquiry. Do not send the resulting report.","help"));
  host.append(box);
  const actions=node("div",undefined,"action");
  const copy=button("Prepare and copy brief",async()=>{
    copy.disabled=true;
    feedback("Checking the source and preparing the private assessment brief…");
    try{
      // This guarded endpoint records a handoff only on an explicit click.
      const handoff=await request("/api/crm/assessment-brief?enquiry="+
        encodeURIComponent(enquiryId)+"&handoff=chatgpt");
      if(handoff.schema!=="ewm-chatgpt-assessment-draft-handoff/v1")
        throw Error("The CRM did not return an assessment-ready brief.");
      const prompt=buildAssessmentChatGptPrompt(handoff);
      const destination=node("a","Open ChatGPT to create the report","primary");
      destination.href="https://chatgpt.com/";
      destination.target="_blank";destination.rel="noopener noreferrer";
      let copied=false;
      try{
        await navigator.clipboard.writeText(prompt);
        copied=true;
      }catch{
        const fallback=node("textarea");
        fallback.className="field";
        fallback.readOnly=true;
        fallback.setAttribute("aria-label","Prepared assessment instructions to copy");
        fallback.value=prompt;
        host.append(fallback);
        fallback.focus();fallback.select();
      }
      copy.textContent=copied?"Copy again":"Select and copy the brief";
      copy.disabled=false;
      if(!copied){
        copy.addEventListener("click",()=>{
          const field=host.querySelector("textarea[readonly]");
          if(field){field.focus();field.select();}
        },{once:true});
      }
      actions.replaceChildren(destination,
        button("The assessment ZIP is ready — Next step",()=>void load(),"secondary"));
      feedback(copied?"The brief has been copied. Open ChatGPT, paste it and create the ZIP. Then return to save it.":
        "The brief is selected. Press Ctrl+C, open ChatGPT and paste it. Then return when the ZIP is ready.");
    }catch(error){
      copy.disabled=false;
      feedback(error instanceof Error?error.message:"The brief could not be prepared.",true);
    }
  });
  actions.append(copy);host.append(actions);
}
function renderReturn(host){
  const box=node("div",undefined,"step");
  box.append(node("strong","What you do"),
    node("p","Choose the finished ZIP file from ChatGPT. If ChatGPT supplied a PDF and JSON instead, choose both together. Then save."));
  host.append(box);
  const label=node("label","Choose the finished assessment ZIP","field");
  const files=node("input");
  files.type="file";files.multiple=true;files.accept=".zip,.pdf,.json,application/zip,application/pdf,application/json";
  files.setAttribute("aria-label","Select one assessment ZIP or its PDF and JSON together");
  label.append(files);host.append(label);
  const actions=node("div",undefined,"action");
  const save=button("Save for my review",async()=>{
    if(!selected)return;
    save.disabled=true;
    feedback("Saving the exact assessment package securely…");
    try{
      const manifest=JSON.parse(await selected.manifest.text());
      const quality=checkAssessmentReturnManifest(manifest);
      if(!quality.ok)throw Error(quality.message);
      const form=new FormData();
      form.set("enquiry_id",enquiryId);
      form.set("handoff_id",manifest.handoff_id);
      form.set("report",selected.pdf);
      form.set("manifest",selected.manifest);
      const result=await request("/api/crm/assessment-report",{method:"POST",body:form});
      if(result.report?.status!=="owner_review"||!validEnquiryId(result.report?.id))
        throw Error("The CRM did not confirm the saved report status. Check the record before trying again.");
      const readback=await request("/api/crm/assessment-report?enquiry_id="+encodeURIComponent(enquiryId));
      const stored=(readback.reports||[]).find(r=>r.id===result.report.id);
      if(!stored||stored.status!=="owner_review")
        throw Error("The report was accepted, but the owner-review readback has not been verified. Do not upload it again.");
      selected=null;
      feedback("Saved and verified for owner review. No customer was contacted.");
      await load();
    }catch(error){
      feedback(error instanceof Error?error.message:"The assessment could not be saved.",true);
      save.disabled=false;
    }
  });
  let selected=null,selectionId=0;
  save.disabled=true;
  files.addEventListener("change",async()=>{
    const run=++selectionId;
    selected=null;save.disabled=true;
    feedback("Checking the selected assessment file…");
    try{
      const pair=await resolveAssessmentReturnFiles(files.files);
      if(run!==selectionId)return;
      if(!pair.ok)throw Error(pair.reason);
      const manifest=JSON.parse(await pair.manifest.text());
      const check=checkAssessmentReturnManifest(manifest);
      if(!check.ok)throw Error(check.message);
      if(!validEnquiryId(manifest.handoff_id))throw Error("This package is missing the correct handoff reference.");
      selected=pair;save.disabled=false;
      feedback("This package has a PDF and matching-format evidence file. Press Save to check it against this exact CRM enquiry.");
    }catch(error){
      if(run!==selectionId)return;
      feedback(error instanceof Error?error.message:"The chosen assessment package could not be checked.",true);
    }
  });
  actions.append(save);host.append(actions);
  host.append(link("Open ChatGPT if you still need the finished ZIP","https://chatgpt.com/","inline-link"));
}
async function showReview(report,isTest,version){
  const host=$("job-content");
  feedback("Checking the saved PDF and review requirements…");
  try{
    const details=await request("/api/crm/assessment-report?id="+encodeURIComponent(report.id));
    if(!currentVersion(version))return;
    if(details.report?.id!==report.id||details.report?.enquiry_id!==enquiryId||
      details.report?.status!=="owner_review"||details.report?.sha256!==report.sha256)
      throw Error("The stored assessment identity or integrity reference could not be matched.");
    const savedPdfUrl="/api/crm/assessment-report?id="+encodeURIComponent(report.id)+"&download=1";
    const downloaded=await fetch(savedPdfUrl,{
      credentials:"same-origin",cache:"no-store",redirect:"manual",
      headers:{accept:"application/pdf"}
    });
    const pdfCheck=await verifyStoredAssessmentPdf(downloaded,details.report);
    if(!currentVersion(version))return;
    if(!pdfCheck.ok)throw Error(pdfCheck.reason);
    const summary=makeOwnerAssessmentReviewSummary(details.report.manifest);
    if(!summary.ok)throw Error(summary.reason||"The report answers could not be checked.");
    const container=node("section",undefined,"summary");
    container.append(node("h2","Main questions"));
    const dl=node("dl");
    for(const item of summary.primary){
      const row=node("div");
      row.append(node("dt",item.label),node("dd",item.value));
      dl.append(row);
    }
    container.append(dl);host.append(container);
    for(const warning of summary.warnings.slice(0,3))host.append(node("p",warning,"warning"));
    host.append(link("Read the verified saved PDF",savedPdfUrl,"secondary"));
    host.append(node("p","Saved report ID: "+report.id+" · Status: owner_review · File integrity verified ("+
      pdfCheck.byte_size.toLocaleString("en-AU")+" bytes).","proof"));
    host.append(node("p","The stored file passed a byte-for-byte checksum check. You still need to read its pages and confirm the customer facts before any real approval.","help"));
    const changes=node("details",undefined,"revisions");
    changes.append(node("summary","Need changes to the report instead?"));
    const noteLabel=node("label","What needs correcting?","field");
    const note=node("textarea");
    note.rows=3;note.maxLength=1000;
    note.placeholder="Explain the change needed, using the source bill or assessment evidence.";
    noteLabel.append(note);
    const requestRevision=button("Request a corrected assessment",async()=>{
      if(note.value.trim().length<3){
        feedback("Describe the correction in at least a few words.",true);note.focus();return;
      }
      requestRevision.disabled=true;feedback("Saving the correction request…");
      try{
        const result=await request("/api/crm/assessment-review",{method:"POST",
          body:JSON.stringify({report_id:report.id,decision:"request_revision",reason:note.value.trim()})});
        if(result.status!=="rejected")throw Error("The revision status was not confirmed.");
        await load();
      }catch(error){
        feedback(error instanceof Error?error.message:"The correction request was not saved.",true);
        requestRevision.disabled=false;
      }
    },"secondary");
    changes.append(noteLabel,requestRevision);
    host.append(changes);
    if(isTest){
      host.append(node("p","Internal test record. Approval and customer sending are disabled.","warning"));
      host.append(link("Return to Today","/crm/today/","primary"));
      feedback("The saved report is ready for technical owner-review testing. Nothing was approved or sent.");
      return;
    }
    const preflight=await request("/api/crm/assessment-approval-readiness?report_id="+encodeURIComponent(report.id));
    if(!currentVersion(version))return;
    if(preflight.ready!==true||report.review_hold===true){
      host.append(node("p","Sending is not yet available: "+
        (Array.isArray(preflight.reasons)?preflight.reasons.slice(0,3).join(" "):
          "the CRM has not verified every requirement."),"warning"));
      host.append(link("Back to Today","/crm/today/","secondary"));
      feedback("The report remains in owner_review. No message has been scheduled.");
      return;
    }
    const subjectLabel=node("label","Email subject","field");
    const subject=node("input");subject.type="text";subject.maxLength=150;
    subject.value="Your Energy With Mark assessment";subjectLabel.append(subject);
    const coverLabel=node("label","Covering email — check this before approval","field");
    const cover=node("textarea");
    cover.value="Hello,\n\nPlease find your free Energy With Mark assessment attached. It explains the information we have so far, the options worth considering and what still needs checking before a formal quote. Please reply if you would like to discuss it.\n\nRegards,\nMark";
    cover.maxLength=7000;coverLabel.append(cover);
    host.append(subjectLabel,coverLabel);
    const approve=button("Approve this PDF and schedule delivery",async()=>{
      approve.disabled=true;feedback("Confirming permission and scheduling this exact report…");
      try{
        const result=await request("/api/crm/assessment-approve",{method:"POST",
          body:JSON.stringify({report_id:report.id,subject:subject.value,cover_email:cover.value})});
        if(result.status!=="queued")throw Error("The CRM did not confirm a queued approval.");
        feedback("Approved and queued. Delivery is not confirmed until Lark Sent is checked.");
        await load();
      }catch(error){
        feedback(error instanceof Error?error.message:"Approval could not be verified.",true);
        approve.disabled=false;
      }
    });
    host.append(node("p","Approval schedules a customer email after the existing delay. It does not mean the email has been sent.","help"));
    host.append(node("div",undefined,"action")).append(approve);
    feedback("Saved PDF and manifest verified. Owner approval is still required.");
  }catch(error){
    if(!currentVersion(version))return;
    host.replaceChildren();
    host.append(link("Back to Today","/crm/today/"));
    feedback(error instanceof Error?error.message:"The saved report could not be checked.",true);
  }
}
void load();
