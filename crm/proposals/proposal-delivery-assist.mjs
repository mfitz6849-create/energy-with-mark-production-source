// Owner-only UI helpers. Do not infer provider delivery or contact authority.
const validKeyPart = value => typeof value === "string" && value.trim().length > 0;
const versionKey = record => JSON.stringify([record.opensolar_project_id, record.proposal_version]);

// Valid to the end of the stated UTC day, matching the server confirmation
// policy. Invalid or missing validity dates are not safe delivery options.
export function proposalAuthorizationStillValid(record, nowMs = Date.now()) {
  const validUntil = record?.valid_until;
  if (typeof validUntil !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)
      || !Number.isFinite(nowMs)) return false;
  const expiry = Date.parse(validUntil + "T23:59:59.999Z");
  return Number.isFinite(expiry)
    && new Date(expiry).toISOString().slice(0,10) === validUntil
    && nowMs <= expiry;
}

export function pendingAuthorizedProposalVersions(lifecycle) {
  if (!Array.isArray(lifecycle)) return [];
  const confirmed = new Set(lifecycle.filter(record =>
    record?.action === "sent_confirmed" &&
    validKeyPart(record.opensolar_project_id) && validKeyPart(record.proposal_version)
  ).map(versionKey));
  const included = new Set();
  const pending = [];
  for (const record of lifecycle) {
    if (record?.action !== "ready_to_send"
      || !validKeyPart(record.opensolar_project_id) || !validKeyPart(record.proposal_version)
      || !validKeyPart(record.proposal_document_id) || record.owner_authorized_delivery !== true
      || !proposalAuthorizationStillValid(record)) continue;
    const key = versionKey(record);
    if (confirmed.has(key) || included.has(key)) continue;
    included.add(key);
    pending.push({
      opensolar_project_id: record.opensolar_project_id,
      proposal_version: record.proposal_version,
    });
  }
  return pending;
}

export function formatApprovedProposalCover(record) {
  if (!record || record.owner_authorized_delivery !== true
    || !proposalAuthorizationStillValid(record)
    || !validKeyPart(record.recipient_email)
    || !validKeyPart(record.covering_subject) || !validKeyPart(record.covering_message)) {
    throw new Error("An exact authorised recipient, subject and message are required.");
  }
  // Real line breaks for copying into Lark Mail; never inject escaped backslash-n text.
  return `To: ${record.recipient_email}\nSubject: ${record.covering_subject}\n\n${record.covering_message}`;
}
