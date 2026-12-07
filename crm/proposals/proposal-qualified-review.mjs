// Evidence of a qualified Class A review is recorded by the owner, not
// independently fetched from Class A or OpenSolar. It never authorises sending.
export function matchingQualifiedProposalReview(events, {
  opensolarProjectId, proposalVersion, assessment, savedDraft, nowMs=Date.now(),
}={}) {
  if (!Array.isArray(events) || !savedDraft || !opensolarProjectId || !proposalVersion
    || !assessment?.request_id || !/^[a-f0-9]{64}$/i.test(String(assessment.report_sha256 ?? ""))
    || !Number.isFinite(nowMs)) return null;
  const draftAt = Date.parse(savedDraft.saved_at ?? savedDraft.recorded_at);
  if (!Number.isFinite(draftAt)) return null;
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
  return events.find(event => {
    if (event?.action !== "installer_review_recorded"
      || event.opensolar_project_id !== opensolarProjectId
      || event.proposal_version !== proposalVersion
      || event.assessment_request_id !== assessment.request_id
      || event.assessment_report_sha256 !== assessment.report_sha256
      || event.linked_draft_recorded_at !== savedDraft.recorded_at
      || event.review_organisation !== "Class A Energy Solutions"
      || typeof event.qualified_reviewer_name !== "string"
      || event.qualified_reviewer_name.trim().length < 5
      || typeof event.qualified_reviewer_role !== "string"
      || event.qualified_reviewer_role.trim().length < 5
      || typeof event.review_summary !== "string"
      || event.review_summary.trim().length < 20
      || typeof event.review_source_reference !== "string"
      || event.review_source_reference.trim().length < 12
      || event.technical_design_checked !== true
      || event.electrical_and_network_checked !== true
      || event.equipment_and_availability_checked !== true
      || event.price_and_rebates_checked !== true
      || event.owner_attested_review !== true
      || event.provider_review_independently_verified !== false
      || event.customer_message_sent !== false
      || event.owner_authorized_delivery !== false
      || typeof event.reviewed_at !== "string" || !iso.test(event.reviewed_at)
      || typeof event.recorded_at !== "string" || !iso.test(event.recorded_at)) return false;
    const reviewed=Date.parse(event.reviewed_at), recorded=Date.parse(event.recorded_at);
    return Number.isFinite(reviewed) && Number.isFinite(recorded)
      && reviewed >= draftAt
      && reviewed <= recorded+5*60_000
      && recorded <= nowMs+5*60_000;
  }) ?? null;
}
