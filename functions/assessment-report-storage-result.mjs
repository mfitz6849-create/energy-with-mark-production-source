// D1 reports changes via SQLite's total_changes(), including trigger updates.
// A successful assessment report insert may therefore report >1 change because
// the assessment_reports_usage_after_insert trigger updates the usage ledger.
export function assessmentReportBatchWasWritten(results) {
  return Array.isArray(results) && results.length === 2 &&
    results.every(result =>
      result?.success !== false &&
      Number.isSafeInteger(result?.meta?.changes) &&
      result.meta.changes >= 1);
}


// The upload handler must never return 201 merely because a trigger made a
// changes count ambiguous. It can recover only when both the exact PDF record
// and the matching audit event are independently found after the batch.
export function assessmentReportCommittedPairMatches(report, event, { id, sha256, byteSize } = {}) {
  const auditId = typeof id === "string" ? "assessment-report-returned:" + id : null;
  return Boolean(
    auditId && typeof sha256 === "string" && /^[a-f0-9]{64}$/i.test(sha256)
    && Number.isSafeInteger(byteSize) && byteSize > 0
    && report && report.id === id && report.sha256 === sha256 && report.byte_size === byteSize
    && event && event.id === auditId
  );
}

/**
 * Persist the owner-review PDF and its audit record as one D1 batch.
 * Returns "created" only after a valid D1 write result or an exact report+audit
 * read-back. Returns "duplicate" only for a different saved report ID owning
 * the same customer/handoff. Never performs customer or provider actions.
 */
export async function commitAssessmentReport(db, { statements, enquiryId, handoffId, reportId, sha256, byteSize }) {
  const expected = { id: reportId, sha256, byteSize };
  const auditId = "assessment-report-returned:" + reportId;
  const verifyOwnCommit = async () => {
    const [report, audit] = await Promise.all([
      db.prepare("SELECT id,sha256,byte_size FROM assessment_reports WHERE id=? AND enquiry_id=? AND handoff_id=? LIMIT 1")
        .bind(reportId, enquiryId, handoffId).first(),
      db.prepare("SELECT id FROM activity_events WHERE id=? AND enquiry_id=? AND event_type='assessment_chatgpt_report_returned' LIMIT 1")
        .bind(auditId, enquiryId).first(),
    ]);
    return assessmentReportCommittedPairMatches(report, audit, expected);
  };
  let results;
  try {
    results = await db.batch(statements);
  } catch (batchError) {
    // Unique(enquiry_id,handoff_id) may have been claimed between preflight
    // and insert. Check before returning a misleading generic 503.
    const occupant = await db.prepare("SELECT id,sha256,byte_size FROM assessment_reports WHERE enquiry_id=? AND handoff_id=? LIMIT 1")
      .bind(enquiryId, handoffId).first();
    if (occupant?.id === reportId && await verifyOwnCommit()) return "created";
    if (occupant?.id && occupant.id !== reportId) return "duplicate";
    throw batchError;
  }
  if (assessmentReportBatchWasWritten(results)) return "created";
  if (await verifyOwnCommit()) return "created";
  throw new Error("report_audit_not_recorded");
}
