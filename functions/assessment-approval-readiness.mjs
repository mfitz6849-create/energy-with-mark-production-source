// Section 3.12: a human-readable readiness result is informational.
// The approval POST still rechecks all authoritative conditions at the moment of approval.
const stopped = new Set(["closed","closed_not_proceeding","declined","complete"]);
export function assessmentApprovalReadinessChecks(report, state = {}) {
  const reasons=[];
  if (!report || typeof report!=="object")
    return {ready:false,reasons:["Assessment report could not be found."]};
  if(report.status!=="owner_review")reasons.push("This report is not awaiting owner approval.");
  if(stopped.has(String(report.enquiry_status||"").trim().toLowerCase())||
     stopped.has(String(report.opportunity_stage||"").trim().toLowerCase())||
     !report.enquiry_status||!report.opportunity_stage)
    reasons.push("This customer enquiry or opportunity is closed or not in an active state.");
  if(Number(report.do_not_contact)===1)reasons.push("The customer has asked not to be contacted.");
  if(Number(report.contact_consent)!==1)
    reasons.push("Permission to email this customer about their enquiry is not recorded.");
  if(String(report.contact_preference||"")!=="email")
    reasons.push("Email is not this customer's recorded contact preference.");
  if(typeof report.email!=="string"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(report.email.trim()))
    reasons.push("The customer's email address is missing or invalid.");
  if(!Number.isInteger(Number(report.byte_size))||Number(report.byte_size)<=0||Number(report.byte_size)>700000)
    reasons.push("The saved PDF is missing or exceeds the 700 KB email limit.");
  if(state.mailboxReady!==true)reasons.push("The connected business email service is not ready.");
  if(state.customerRefused===true)reasons.push("The customer expressly declined AI-assisted assessment preparation.");
  if(state.reviewDecision==="hold")reasons.push("This assessment is on hold. Review the missing information and resume it.");
  else if(["reject","request_revision"].includes(state.reviewDecision))
    reasons.push("The owner rejected this report or requested a new version.");
  if(state.evidenceChanged!==false)
    reasons.push("Bills, checked evidence or privacy preferences changed after this PDF was prepared.");
  if(state.customerReplied!==false)reasons.push("A newer customer email needs review before delivery.");
  if(state.pdfIntegrity!==true)reasons.push("The stored PDF has not passed its integrity check.");
  if(state.manifestValid!==true)
    reasons.push("The report manifest is incomplete or does not match the saved PDF.");
  if(state.fictional===true)
    reasons.push("Fictional internal test reports must never be sent to customers.");
  return {ready:reasons.length===0,reasons};
}
export function isFictionalAssessmentReport(manifest){
  return Boolean(manifest&&typeof manifest==="object"&&(
    typeof manifest.synthetic_test_marker==="string"&&manifest.synthetic_test_marker.trim() ||
    manifest.artifact_origin==="simulated_internal_fixture_not_ai_return"
  ));
}
