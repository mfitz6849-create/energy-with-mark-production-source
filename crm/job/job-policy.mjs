// Owner work navigation. Only saved CRM evidence changes the current step.
// A click, copied brief or selected file is never proof that work is finished.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const validEnquiryId = value => typeof value === "string" && UUID.test(value);
export const syntheticReference = value => /^EWM-AUDIT-TEST-/i.test(String(value || "")) || String(value || "").toUpperCase() === "EWM-F3DC2B4174";
export function guidedCustomerHref(job) {
  if (!job || !["customers","assessments"].includes(job.source)) return null;
  // Do not intercept unrelated appointments, proposals or customer follow-ups
  // until those work types have their own verified single-job controls.
  if (job.source === "customers" && !/(?:assess|electricity|bill|energy)/i.test(String(job.title || ""))) return null;
  const href = String(job.href || "");
  const match = /(?:[?&](?:focus_enquiry|enquiry)=|#crm-enquiry-)([0-9a-f-]{36})(?:[&#?]|$)/i.exec(href);
  if (!match || !validEnquiryId(match[1])) return null;
  return "/crm/job/?enquiry=" + encodeURIComponent(match[1].toLowerCase());
}
export function assessmentJobStep(caseRow, reports) {
  const rows = Array.isArray(reports) ? reports : [];
  const latest = rows[0] || null;
  if (latest) {
    if (latest.status === "owner_review") return "review";
    if (["approved","sent"].includes(latest.status)) return "delivery";
    if (latest.status === "rejected") return "prepare";
    // Unknown statuses are never represented as completed.
    return "check";
  }
  if (!caseRow || typeof caseRow !== "object") return "check";
  if (caseRow.key === "handoff") return "return";
  if (caseRow.key === "facts_reviewed" || caseRow.key === "revision") return "prepare";
  if (caseRow.key === "bill_received") return "bill";
  if (caseRow.key === "intake") return "enquiry";
  if (caseRow.key === "sent_confirmed" || caseRow.key === "follow_up_planned") return "delivery";
  return "check";
}
export function nextGuidedStep(current, evidence) {
  // Navigation is available only when the next step was verified in CRM.
  const actual = assessmentJobStep(evidence?.caseRow, evidence?.reports);
  if (current === "prepare" && actual === "return") return "return";
  if (current === "return" && actual === "review") return "review";
  if (current === "review" && actual === "delivery") return "delivery";
  return null;
}
