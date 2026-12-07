export const proposalEvidenceOptions = Object.freeze({
  bill_pages: "Complete electricity bill pages",
  switchboard_meter_photos: "Safe front-view meter or switchboard photos",
  ground_level_roof_photos: "Ground-level roof views",
  existing_inverter_details: "Existing inverter label or model",
  battery_location_view: "Possible battery location view",
  operating_profile_future_loads: "Business, farm or community operating profile / future loads",
  multi_site_meter_mapping: "Multi-site meter and NMI mapping",
  installer_site_review: "Installer site review or technical confirmation",
});

export const proposalEvidenceStatuses = Object.freeze({
  verified: "Verified by owner",
  received_unverified: "Received — not yet verified",
  still_needed: "Still needed",
  installer_only: "Installer or qualified specialist only",
  not_required: "Not required for this site's scope",
});

const cleanText = (value, maxLength) => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length <= maxLength ? clean : null;
};

export function parseProposalEvidenceUpdate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Enter a valid evidence update." };
  }
  const evidenceKey = cleanText(input.evidence_key, 80);
  if (!evidenceKey || !Object.hasOwn(proposalEvidenceOptions, evidenceKey)) {
    return { ok: false, error: "Choose a valid evidence item." };
  }
  const status = cleanText(input.status, 40);
  if (!status || !Object.hasOwn(proposalEvidenceStatuses, status)) {
    return { ok: false, error: "Choose one of the listed evidence statuses." };
  }
  const sourceReference = cleanText(input.source_reference ?? "", 200);
  const ownerNote = cleanText(input.owner_note ?? "", 800);
  if (sourceReference === null || ownerNote === null) {
    return { ok: false, error: "Shorten the source reference or internal note." };
  }
  if (["verified", "received_unverified"].includes(status) && !sourceReference) {
    return { ok: false, error: "Add a source reference for received evidence." };
  }
  if (["verified", "still_needed", "installer_only", "not_required"].includes(status) && !ownerNote) {
    return { ok: false, error: "Add an internal note explaining this evidence status." };
  }
  return {
    ok: true,
    value: {
      evidence_key: evidenceKey,
      evidence_title: proposalEvidenceOptions[evidenceKey],
      status,
      status_label: proposalEvidenceStatuses[status],
      source_reference: sourceReference || null,
      owner_note: ownerNote || null,
    },
  };
}

