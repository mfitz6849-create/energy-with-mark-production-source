// Shared fail-closed eligibility for customer-facing assessment work.
// Retained records can still be viewed by the owner; none may initiate a
// new ChatGPT handoff, PDF return or scheduled email if the case is closed.
const closedStatuses = new Set(["closed", "closed_not_proceeding", "declined", "complete"]);
export function assessmentCaseIsActive(enquiryStatus, opportunityStage) {
  const enquiry = typeof enquiryStatus === "string" ? enquiryStatus.trim().toLowerCase() : "";
  const stage = typeof opportunityStage === "string" ? opportunityStage.trim().toLowerCase() : "";
  return Boolean(enquiry && stage) && !closedStatuses.has(enquiry) && !closedStatuses.has(stage);
}
