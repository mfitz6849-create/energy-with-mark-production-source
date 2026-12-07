// Read-only summary of the formal CRM report endpoint. An internal print worksheet
// never counts as a returned, reviewed, approved or delivered formal assessment.
const dateText=s=>{
 if(typeof s!=="string"||s.length>80||!Number.isFinite(Date.parse(s)))return "";
 return new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"short",day:"numeric"}).format(new Date(s));
};
const stepsNoReport=[
 "Review the original bill and finish the private preparation worksheet if useful.",
 "Check this customer's permission for a formal AI-assisted assessment handoff in My Business Today.",
 "Return a finished PDF and matching JSON manifest to the existing formal CRM workflow. Only that returned report can be reviewed and approved."
];
export function formalReportSummary(data){
 if(!data||typeof data!=="object"||!Array.isArray(data.reports))
  throw Error("The formal report record could not be read reliably.");
 const reports=data.reports.filter(x=>x&&typeof x==="object"&&typeof x.id==="string");
 if(!reports.length)return {kind:"neutral",title:"No formal assessment report returned",
  description:"There is no formal PDF and matched manifest returned in this CRM record. The private printable draft does not count as a formal report or permission to send.",
  actions:stepsNoReport,count:0};
 // API returns latest formal report first. Do not mix an older report's send receipt with the latest.
 const r=reports[0],suffix=dateText(r.created_at)?" · "+dateText(r.created_at):"";
 if(r.status==="owner_review"){
  if(r.review_hold===true)return {kind:"hold",title:"Formal report on owner hold"+suffix,
   description:"A saved formal report is held. No approval or delivery is allowed until the original CRM review process clears the hold.",
   actions:["Read the saved PDF and owner hold reason.","Use the existing report controls to resume review or request a revision.","Recheck the source manifest and bill evidence before considering approval."],count:reports.length};
  return {kind:"review",title:"Formal report awaiting owner review"+suffix,
   description:"A formal report is saved for review. This is not evidence of approval or customer delivery.",
   actions:["Open the saved report and check all claims against the original bills.","Compare its source manifest, assumptions, customer needs and any unresolved questions.","Use the existing CRM readiness check before approving anything."],count:reports.length};
 }
 const delivery=Array.isArray(r.delivery)?r.delivery.filter(x=>x&&typeof x==="object"):[];
 const confirmed=delivery.some(x=>x.status==="sent_confirmed"&&typeof x.sent_confirmed_at==="string"&&Number.isFinite(Date.parse(x.sent_confirmed_at)));
 if(confirmed)return {kind:"confirmed",title:"Assessment email sent — confirmed in CRM"+suffix,
  description:"The formal report has a linked sent-confirmed delivery receipt. This does not prove customer receipt, reading, agreement or acceptance.",
  actions:["Review the customer response and next action in CRM and Lark.","Arrange the appropriate follow-up.","Do not mistake a sent assessment for an accepted proposal."],count:reports.length};
 const d=delivery[0];
 if(["uncertain","held","cancelled"].includes(d?.status))return {kind:"hold",title:"Assessment delivery needs attention"+suffix,
  description:"Delivery is recorded as "+d.status.replaceAll("_"," ")+". No sent-confirmed receipt was returned.",
  actions:["Check the original CRM queue reason and the Lark Sent folder.","Do not send or resend a second copy while the result is uncertain.","Use the established recovery or new approval process after checking."],count:reports.length};
 if(["queued","sending","accepted_by_lark"].includes(d?.status))return {kind:"pending",title:"Assessment delivery not confirmed"+suffix,
  description:"The recorded state is "+d.status.replaceAll("_"," ")+". A queued or provider-accepted email is not a verified sent delivery.",
  actions:["Monitor the existing CRM delivery record and linked Lark Sent confirmation.","Do not manually resend while delivery is unresolved."],count:reports.length};
 if(r.status==="approved"||r.status==="sent")return {kind:"pending",title:r.status==="approved"?"Approved report — delivery not verified"+suffix:"CRM says sent — receipt not verified"+suffix,
  description:data.delivery_monitoring_available===false?"Delivery monitoring is unavailable. Report approval or a sent label alone does not prove delivery.":"No linked sent-confirmed receipt was returned. Do not assume the customer received it.",
  actions:["Check the report, queue and Lark Sent folder from the original CRM record.","Avoid duplicate sending; verify current permissions before any recovery."],count:reports.length};
 return {kind:"hold",title:"Formal report status needs checking"+suffix,
  description:"The latest stored report has an unrecognised status. Do not infer an approval or delivery.",
  actions:["Review the original formal report in My Business Today before taking action."],count:reports.length};
}
