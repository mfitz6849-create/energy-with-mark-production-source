// A formal delivery approval must descend from a real, owner-attested
// OpenSolar DRAFT recorded against this exact case, project, version and
// assessment. This does NOT verify OpenSolar's API, installer design or price.
export function matchingOwnerAttestedOpenSolarDraft(lifecycle, {
  opensolarProjectId, proposalVersion, currentAssessment, nowMs=Date.now(),
}={}) {
  if (!Array.isArray(lifecycle) || !opensolarProjectId || !proposalVersion
    || !currentAssessment?.request_id || !/^[a-f0-9]{64}$/i.test(String(currentAssessment.report_sha256 ?? ""))
    || !Number.isFinite(nowMs)) return null;
  const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
  return lifecycle.find(draft => {
    if (draft?.action !== "draft_saved"
      || draft.opensolar_project_id !== opensolarProjectId
      || draft.proposal_version !== proposalVersion
      || draft.assessment_request_id !== currentAssessment.request_id
      || draft.assessment_report_sha256 !== currentAssessment.report_sha256
      || draft.owner_verified_draft !== true || draft.owner_attestation_recorded !== true
      || draft.customer_message_sent !== false || draft.owner_authorized_delivery !== false
      || !/^[a-f0-9]{64}$/i.test(String(draft.snapshot_fingerprint ?? ""))
      || typeof draft.source_reference !== "string" || draft.source_reference.trim().length < 8
      || typeof draft.recorded_at !== "string" || !timestamp.test(draft.recorded_at)
      || typeof draft.saved_at !== "string" || !timestamp.test(draft.saved_at)) return false;
    const recorded=Date.parse(draft.recorded_at), saved=Date.parse(draft.saved_at);
    return Number.isFinite(recorded) && Number.isFinite(saved)
      && saved <= recorded + 5*60_000 && recorded <= nowMs + 5*60_000;
  }) ?? null;
}

