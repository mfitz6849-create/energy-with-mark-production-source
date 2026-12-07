// Workflow 3.12: the report hold is an auditable owner decision, not a PDF status.
// Keep SQLite's existing status constraint unchanged; never infer release from age.
export const assessmentReviewDecisionEvent = "assessment_report_owner_review_decision";
export function latestAssessmentReviewDecision(events, reportId, reportSha) {
  if (!Array.isArray(events) || typeof reportId !== "string" ||
      !/^[a-f0-9]{64}$/i.test(String(reportSha || ""))) return null;
  const ordered = events.slice().sort((a,b) =>
    String(b?.occurred_at || "").localeCompare(String(a?.occurred_at || "")) ||
    String(b?.id || "").localeCompare(String(a?.id || "")));
  for (const row of ordered) {
    if (row?.event_type && row.event_type !== assessmentReviewDecisionEvent) continue;
    let details;
    try { details = JSON.parse(row?.details_json || "null"); } catch { continue; }
    if (details?.report_id !== reportId || details?.report_sha256 !== reportSha) continue;
    if (["hold","resume","reject","request_revision"].includes(details.decision)) return details.decision;
  }
  return null;
}
export function assessmentReportReviewIsHeld(decision) { return decision === "hold"; }
export function assessmentReportApprovalBlock(decision) {
  return decision === "hold" ? "owner_review_hold" :
    ["reject","request_revision"].includes(decision) ? "owner_requested_report_change" : null;
}
// The saved PDF must never be approved after the source or owner-verified values
// change. This check complements, rather than replaces, the Worker send-time gate.
export const evidenceChangeSinceReportSql = `SELECT 1 AS stale
  WHERE EXISTS(SELECT 1 FROM bill_documents
    WHERE enquiry_id=? AND julianday(created_at)>julianday(?))
  OR EXISTS(SELECT 1 FROM activity_events
    WHERE enquiry_id=?
      AND event_type IN ('customer_bill_documents_received',
                         'owner_bill_document_removed',
                         'owner_bill_source_facts_reviewed','customer_assessment_chatgpt_handoff_permission')
      AND julianday(occurred_at)>julianday(?))
  LIMIT 1`;
export async function assessmentEvidenceChangedAfterReport(db, enquiryId, reportCreatedAt) {
  if (!db || !enquiryId || !Number.isFinite(Date.parse(reportCreatedAt))) return true;
  const row=await db.prepare(evidenceChangeSinceReportSql)
    .bind(enquiryId,reportCreatedAt,enquiryId,reportCreatedAt).first();
  return Boolean(row?.stale);
}
