// Read-only owner guide for one exact OpenSolar proposal version.
// Current signed-in CRM data remains authoritative. No model execution or provider writes.
import {melbourneDateKey} from "../shared/melbourne-time.mjs";
const isText=x=>typeof x==="string"&&x.trim().length>0;
const sortStamp=r=>{const raw=String(r?.recorded_at||"");const s=/^\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d$/.test(raw)?raw.replace(" ","T")+"Z":raw;const d=Date.parse(s);return Number.isFinite(d)?d:0};
const keyFor=r=>JSON.stringify([String(r.opensolar_project_id||""),String(r.proposal_version||"")]);
const match=(r,k)=>r&&keyFor(r)===k;
const STEPS=[
  ["assessment","Assessment delivered"],
  ["proposal","Proposal sent"],
  ["acceptance","Customer acceptance recorded"],
  ["design","Class A post-contract status recorded"],
  ["handover","Installer handover recorded"],
  ["installation","Installation completed"],
  ["aftercare","Aftercare review recorded"]
];
const ADVICE={
 hold:{
  title:"Keep customer contact on hold",
  who:"You, supported by Customer Service",
  why:"The protected record does not currently permit proposal-related customer contact. It must not be bypassed.",
  how:["Open the original customer record and check consent, identity and do-not-contact restrictions.","Review internal project evidence without contacting the customer.","Only use the approved permission/identity workflow when genuine evidence permits a change.","Ask for an owner decision only after the restriction is properly resolved."],
  finished:"The restriction is accurately recorded or lawfully resolved in the existing CRM. No contact is sent from this guide.",
  anchor:"#proposal-select-title"
 },
 unknown:{
  title:"Confirm the customer and proposal evidence",
  who:"You, with the AI Business Manager",
  why:"A necessary protected source could not be checked, so the system cannot reliably recommend the next customer action.",
  how:["Check that the selected enquiry matches the customer you intend to review.","Open the existing readiness, proposal and project record panels below.","Resolve the missing source or sign-in issue without changing customer data.","Only proceed when the exact record and its permissions can be verified."],
  finished:"All required sources are accessible and match the same customer.",
  anchor:"#proposal-select-title"
 },
 readiness:{
  title:"Check what is missing before preparing a proposal",
  who:"You and the Energy Assessment specialist; qualified Class A designer for technical checks",
  why:"The current readiness record does not establish everything required to prepare an accurate customer proposal.",
  how:["Open the evidence checklist and identify each unsupported item.","Check the correct property, electricity bill and genuine Lark Sent assessment record.","Record the customer's actual request and ask for meter-box or site photos only where necessary.","Prepare a source-supported case pack; request Class A design and pricing when appropriate. Do not send a speculative quote."],
  finished:"The existing readiness check supports proposal preparation for the correct customer and property.",
  anchor:"#evidence-title"
 },
 draft:{
  title:"Prepare and save the exact OpenSolar draft",
  who:"You, with Proposals & Installation and qualified Class A staff",
  why:"The customer record supports preliminary proposal work but does not yet show a verified final customer proposal.",
  how:["Open the current preparation note and source-linked OpenSolar input worksheet.","Have the actual customer, bill facts, site and appropriate equipment assumptions checked.","Prepare and save the draft in Class A-branded OpenSolar; record the exact draft project and version.","Resolve unsupported design, compliance or price assumptions with qualified Class A staff as needed; do not claim engineering sign-off."],
  finished:"The exact saved draft and source-supported assumptions are recorded; nothing has been sent to the customer.",
  anchor:"#work-handoff-title"
 },
 classA:{
  title:"Obtain qualified Class A design and price review",
  who:"Qualified Class A designer or reviewer, with your coordination",
  why:"An OpenSolar draft exists, but a matching qualified installer review for this version has not been confirmed.",
  how:["Select the exact saved OpenSolar project and draft version.","Ask Class A to check system design, electrical and network requirements, equipment, rebates and pricing.","Record the actual named qualified reviewer and source reference, not an assumed approval.","Review and correct the draft before preparing the exact final PDF for owner authorization."],
  finished:"The same proposal version has a genuine recorded qualified Class A review.",
  anchor:"#work-handoff-title"
 },
 approval:{
  title:"Check the exact proposal and decide whether to approve delivery",
  who:"You, with qualified Class A support for unresolved technical questions",
  why:"The exact saved proposal must match its source facts and receive owner authorization before any customer delivery.",
  how:["Open the exact saved OpenSolar project and version; do not imply Class A engineering approval unless separately recorded.","Check the savings assumptions, equipment, price, incentives, warranty, terms and PDF with the source assessment.","Check the customer's correct recipient address and existing lawful contact permission.","Approve the exact PDF and covering message only in the original guarded form, or request changes."],
  finished:"The exact proposal version, reviewed PDF, recipient and owner authorization are recorded; delivery has not yet been assumed.",
  anchor:"#lifecycle-title"
 },
 delivery:{
  title:"Confirm delivery of the approved proposal",
  who:"You, supported by Customer Service and Lark Mail",
  why:"An approved proposal is not proof of a sent email or that the customer received it.",
  how:["Select the exact authorized proposal version and check that its approval is still valid.","Use the existing permitted Lark process for the matching PDF and covering email; do not resend if delivery is uncertain.","Check the Lark Sent folder for the actual message, recipient and matching PDF/version.","Record that same verified Sent message in the existing delivery form; only then plan customer follow-up."],
  finished:"The exact proposal version and actual Lark Sent-folder message are matched in the CRM.",
  anchor:"#lifecycle-title"
 },
 expired:{
  title:"Review expired proposal authorization before any delivery",
  who:"You and qualified Class A staff",
  why:"The stored authorization may have expired or may not cover the currently displayed proposal version.",
  how:["Check the proposal date, agreed validity, exact OpenSolar version and customer circumstances.","Ask Class A to reconfirm technical design, current costs, incentives and terms as necessary.","Create and approve a genuinely current exact proposal package through the original workflow.","Do not reuse an expired authorization or send the outdated file."],
  finished:"A fresh matching proposal version has valid recorded authorization before any customer send.",
  anchor:"#lifecycle-title"
 },
 decision:{
  title:"Discuss the delivered proposal and record the customer's decision",
  who:"You and the customer; Class A for installation or technical questions",
  why:"A matching proposal send was recorded, but the selected version does not have verified customer acceptance.",
  how:["Review the actual delivered PDF, covering email and any linked customer replies.","Check the customer's agreed contact preference, permission and existing reminder agreement.","Discuss questions, operating costs, system choice, finance and objections without guaranteeing savings.","Record only the customer's real decision and agreed next action; do not treat silence as acceptance."],
  finished:"The customer's actual decision or expressly agreed follow-up is recorded against the correct proposal version.",
  anchor:"#direction-title"
 },
 confirmation:{
  title:"Record Class A's post-contract status",
  who:"You, informed by Class A if an issue is raised",
  why:"Following customer acceptance, Class A engineering and relevant teams review the project before installation can be booked. A formal acknowledgement is not normally sent to you.",
  how:["Confirm the actual customer-signed OpenSolar contract has been recorded.","Use the simple Class A status control to record whether any issue has been reported to you.","If an issue was raised, record the concern and coordinate with Class A. Otherwise record only that no issue has been reported.","Do not state that an engineering sign-off or installation booking has independently been verified."],
  finished:"The owner's real Class A issue/no-issue observation is recorded for the accepted version.",
  anchor:"#proposal-sales-job"
 },
 sharing:{
  title:"Check customer permission for the installer handover",
  who:"You, with Customer Service and Class A",
  why:"Handover of customer files needs a current permission that applies to this exact project.",
  how:["Confirm which meter-box photographs, bills or project notes Class A genuinely needs.","Check the customer's permission to share those files and the existing bill-storage consent.","Record the authorized sharing decision for the matching accepted project version.","Leave all file transfers on hold until the original permission controls are satisfied."],
  finished:"Current customer sharing permission and the exact approved file scope are recorded.",
  anchor:"#project-milestone-title"
 },
 handover:{
  title:"Prepare and file the accepted project handover",
  who:"You, with the Class A installation team",
  why:"The accepted project is confirmed and its customer-authorized information needs to reach the installer.",
  how:["Check the accepted OpenSolar project/version, Class A confirmation and current customer file-sharing permission.","Prepare the owner-only handover package from permitted files and verify its contents.","File the correct documents in the real project Drive folder and arrange actual Class A access manually.","Record the real filing/reference after checking it; an internal package download is not proof of transfer."],
  finished:"Manual handover filing and source evidence are recorded for the exact accepted project.",
  anchor:"#project-milestone-title"
 },
 installation_date:{
  title:"Confirm the installation date and customer arrangements",
  who:"Class A schedules installation; you coordinate the customer-facing follow-up",
  why:"Installer handover has been recorded but the next actual installation appointment has not been verified.",
  how:["Ask Class A for the genuine agreed installation date and any required site access.","Verify the appointment with the customer and note any property-owner permission needs.","Record the date and Class A reference in the existing project milestone form.","Avoid describing an estimate as a confirmed booking."],
  finished:"The real expected installation date and responsible installer are recorded.",
  anchor:"#project-milestone-title"
 },
 installation:{
  title:"Verify what happened at installation",
  who:"Class A installer, with your customer follow-up",
  why:"A planned installation is not proof that equipment was installed or commissioned.",
  how:["Obtain the actual installer outcome, completion date and any commissioning or network issues.","Ask the customer whether there are unresolved concerns or handover questions.","Record completed, rescheduled, not installed or issues using the real Class A evidence.","Route safety, warranty and technical matters to the installer; do not diagnose faults from this guide."],
  finished:"A verified installation outcome and any outstanding issues are recorded in the original project history.",
  anchor:"#project-milestone-title"
 },
 issue:{
  title:"Resolve or refer the open installation or customer issue",
  who:"Class A for installation, safety and warranty; you for coordination",
  why:"A recorded project dispute, change or technical issue takes priority over ordinary aftercare or commission claims.",
  how:["Open the exact issue and identify its real Class A or customer source.","Refer technical, safety, warranty or installation matters to the responsible qualified installer.","Agree who will respond and by when without promising an unverified resolution.","Record actual evidence when resolved; don't mark it complete simply because a referral was made."],
  finished:"The issue is genuinely resolved and the matching evidence and follow-up have been saved.",
  anchor:"#project-milestone-title"
 },
 payment:{
  title:"Reconcile installation and final customer payment evidence",
  who:"Class A handles installation and customer payment; you check the commission implications",
  why:"A completed installation does not by itself prove a final payment or commission entitlement.",
  how:["Check the genuine Class A final payment request and its status in OpenSolar.","Obtain source evidence of any completed customer payment; do not ask for card or banking details here.","Record the exact project and final payment milestone only when supported.","Keep Mark's commission separate from customer payment and clearly label expected vs received amounts."],
  finished:"The genuine final customer payment outcome is supported and recorded; commission status is checked separately.",
  anchor:"#project-milestone-title"
 },
 commission:{
  title:"Verify your commission status",
  who:"You and Class A accounts",
  why:"Installation and customer payment have milestones, but Mark's commission status still needs source-backed reconciliation.",
  how:["Review the Class A commission agreement and any earned trigger for this exact project.","Check the verified customer-payment and invoice or remittance evidence.","Record whether commission is not due, expected, invoiced or actually received; include the amount only when verified.","Follow up with Class A accounts only on a genuinely due outstanding item."],
  finished:"The commission is accurately recorded as expected, due, or received with matching evidence; no cash amount is invented.",
  anchor:"#project-milestone-title"
 },
 care:{
  title:"Prepare appropriate customer aftercare",
  who:"You and Customer Service, with Class A for technical and warranty issues",
  why:"The installation and financial milestones are recorded, but a real aftercare review still needs checking.",
  how:["Check for customer installation concerns, faults, open support issues or warranty needs.","Confirm the customer permits and wants the relevant service follow-up.","Prepare the correct check-in, bill review or maintenance guidance without assuming savings.","Record the genuine outcome and any agreed longer-term care or referral request; do not send promotional contact without a lawful basis."],
  finished:"A real aftercare review or agreed follow-up is recorded; replies and provider delivery are confirmed separately.",
  anchor:"#project-milestone-title"
 },
 final:{
  title:"Review ongoing customer care",
  who:"You, supported by Customer Service and Marketing & Creative",
  why:"The core project milestones are recorded. Continue only appropriate service requests, genuine reviews and referrals.",
  how:["Check for any new customer issue, changed energy use or qualified installer advice.","Offer service guidance only on an appropriate authorised basis.","Request honest feedback without offering incentives for positive reviews.","Record any actual reply, changed circumstances or agreed future action in the original customer record."],
  finished:"Current care status is recorded. Do not invent reviews, referrals or further sales.",
  anchor:"#project-milestone-title"
 }
};
const safeKey=r=>r&&isText(r.opensolar_project_id)&&isText(r.proposal_version);
export function proposalVersions(lifecycle=[],milestones=[]){
 const all=[...(Array.isArray(lifecycle)?lifecycle:[]),...(Array.isArray(milestones)?milestones:[])].filter(safeKey);
 const grouped=new Map();
 for(const x of all){const key=keyFor(x),old=grouped.get(key);const newest=Math.max(old?.last_at||0,sortStamp(x));grouped.set(key,{key,opensolar_project_id:String(x.opensolar_project_id),proposal_version:String(x.proposal_version),last_at:newest});}
 return [...grouped.values()].sort((a,b)=>b.last_at-a.last_at||a.key.localeCompare(b.key));
}
function hasAction(records,action){return records.some(x=>x.action===action);}
const validAuthorization=(r,now)=>{
 if(!r||r.owner_authorized_delivery!==true||!isText(r.proposal_document_id))return false;
 const date=String(r.valid_until||"");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
 const calendar=Date.parse(date+"T00:00:00Z");
 if(!Number.isFinite(calendar)||new Date(calendar).toISOString().slice(0,10)!==date||!Number.isFinite(now.getTime()))return false;
 return melbourneDateKey(now)<=date;
};
export function buildProjectGuide(readiness,lifecycle,milestones,{selectedKey=null,now=new Date()}={}){
 if(!readiness||!lifecycle||!milestones||!Array.isArray(lifecycle.lifecycle)||!Array.isArray(milestones.milestones)||
  !isText(readiness.enquiry_id)||!Array.isArray(readiness.evidence)||readiness.enquiry_id===null){
  return {verified:false,title:"Proposal and installation evidence unavailable",reason:"A required owner record did not load. No outcome or deadline can be assumed.",versions:[],actions:[],progress:[],steps:[],anchor:"#proposal-select-title"};
 }
 const versions=proposalVersions(lifecycle.lifecycle,milestones.milestones);
 const pkg=versions.find(x=>x.key===selectedKey)||(!selectedKey?versions[0]:null);
 const same=pkg?lifecycle.lifecycle.filter(x=>match(x,pkg.key)):[];
 const ms=pkg?milestones.milestones.filter(x=>match(x,pkg.key)):[];
 const approved=same.find(x=>x.action==="ready_to_send"&&x.owner_authorized_delivery===true);
 const sent=hasAction(same,"sent_confirmed");
 const accepted=hasAction(ms,"customer_acceptance_recorded");
 const confirmed=hasAction(ms,"class_a_project_confirmed");
 const handover=hasAction(ms,"installer_handover_filed");
 const date=hasAction(ms,"installation_date_recorded");
 const installed=ms.some(x=>x.action==="installation_outcome_confirmed"&&x.outcome==="completed");
 const latestInstall=ms.filter(x=>x.action==="installation_outcome_confirmed").at(-1);
 const shareDecision=ms.filter(x=>["customer_handover_share_authorized_recorded","customer_handover_share_withdrawn_recorded"].includes(x.action)).at(-1);
 const shareAllowed=shareDecision?.action==="customer_handover_share_authorized_recorded";
 const finalPaid=hasAction(ms,"final_customer_payment_reconciled");
 const commission=hasAction(ms,"commission_payment_reconciled");
 const care=hasAction(ms,"aftercare_owner_review_task_recorded");
 const exceptions=ms.filter(x=>["project_dispute_recorded","installer_issue_referred","project_variation_referred"].includes(x.action));
 const resolved=new Set(ms.filter(x=>x.action==="project_exception_resolved"&&x.resolves_event_id).map(x=>x.resolves_event_id));
 const unresolved=exceptions.filter(x=>!resolved.has(x.id));
 const cancelled=hasAction(ms,"project_cancellation_recorded");
 const review=hasAction(same,"installer_review_recorded");
 const classARow=(milestones.class_a_statuses||[]).find(x=>x.internal_project_ref===pkg?.opensolar_project_id&&x.proposal_version===pkg?.proposal_version);
 const noIssueReported=classARow?.class_a_status==="no_issue_reported";
 const classAIssueReported=classARow?.class_a_status==="issue_reported";
 const draft=hasAction(same,"draft_saved");
 const assessment=!!readiness.current_assessment;
 const readinessStatus=String(readiness.readiness?.status||"unavailable");
 const contactAllowed=lifecycle.contact_permitted===true;
 let stage="unknown";
 if(!contactAllowed)stage="hold";
 else if(cancelled)stage="unknown";
 else if(unresolved.length||classAIssueReported||latestInstall?.outcome==="completed_with_issues")stage="issue";
 else if(accepted&&!confirmed&&!noIssueReported)stage="confirmation";
 else if(accepted&&(confirmed||noIssueReported))stage=(!shareAllowed||milestones.bill_storage_consent!==true)&&!handover?"sharing":!handover?"handover":!date?"installation_date":!latestInstall||["rescheduled","not_installed","uncertain"].includes(latestInstall.outcome)?"installation":!installed?"issue":!finalPaid?"payment":!commission?"commission":!care?"care":"final";
 else if(!assessment||!["ready_for_proposal","preliminary_conditional_design_possible"].includes(readinessStatus))stage="readiness";
 else if(!pkg||!draft)stage="draft";
 else if(!approved)stage="approval";
 else if(!sent)stage=validAuthorization(approved,now)?"delivery":"expired";
 else if(!accepted)stage="decision";
 else if((!shareAllowed||milestones.bill_storage_consent!==true)&&!handover)stage="sharing";
 else if(!handover)stage="handover";
 else if(!date)stage="installation_date";
 else if(!latestInstall||["rescheduled","not_installed","uncertain"].includes(latestInstall.outcome))stage="installation";
 else if(!installed)stage="issue";
 else if(!finalPaid)stage="payment";
 else if(!commission)stage="commission";
 else if(!care)stage="care";
 else stage="final";
 if(cancelled)stage="hold";
 const advice=ADVICE[stage]||ADVICE.unknown;
 const done={assessment:assessment,design:noIssueReported||confirmed,proposal:sent,acceptance:accepted,handover,installation:installed,aftercare:care};
 const progress=STEPS.map(([key,label])=>({key,label,confirmed:done[key]===true}));
 const selectedVersion=pkg?pkg.opensolar_project_id+" · "+pkg.proposal_version:"No exact proposal version recorded";
 const evidence={
  readiness_status:readinessStatus,assessment_sent_confirmed:assessment,
  owner_authorized:!!approved,proposal_sent_confirmed:sent,
  customer_acceptance_recorded:accepted,class_a_confirmation_recorded:confirmed,
  handover_recorded:handover,installation_date_recorded:date,
  installation_completed:installed,final_customer_payment_recorded:finalPaid,
  commission_reconciled:commission,aftercare_review_recorded:care,
  unresolved_issues:unresolved.length,contact_permitted:contactAllowed,
  bill_storage_consent:milestones.bill_storage_consent===true
 };
 return {verified:true,stage,selected_version:selectedVersion,selected_key:pkg?.key||null,versions,evidence,progress,
  title:advice.title,who:advice.who,what:advice.title,where:"The matching exact OpenSolar version and existing owner-only project workflow in this business system.",
  when:"Next appropriate business work period. No customer appointment or due date is inferred from event timestamps.",
  why:advice.why,how:[...advice.how],finished_when:advice.finished,anchor:advice.anchor,
  questions:["Does the source record refer to the correct customer, property and exact OpenSolar version?","Is this a real provider/customer confirmation, or only an internal note or prepared draft?","Who needs to act next, and what evidence will prove completion?"],
  caution:contactAllowed?"The guide is advisory. The existing guarded forms control all approvals, provider actions and customer contact.":"Customer contact is blocked in this source; do not use the guide to change permissions.",
  last_checked:new Date(now).toISOString()};
}
