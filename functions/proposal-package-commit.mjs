// Verify that an owner-authorised OpenSolar PDF and its lifecycle audit
// committed together. Never sends mail or calls a provider.
export function proposalPackageCommittedPairMatches(document, audit, expected = {}) {
  if (!document || !audit || typeof audit.details_json !== "string") return false;
  if (!expected.documentId || !expected.auditId || !expected.enquiryId
      || !expected.opensolarProjectId || !expected.proposalVersion
      || typeof expected.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(expected.sha256)
      || !Number.isSafeInteger(expected.byteSize) || expected.byteSize < 1) return false;
  if (document.id !== expected.documentId || document.sha256 !== expected.sha256
      || Number(document.byte_size) !== expected.byteSize
      || audit.id !== expected.auditId) return false;
  let event;
  try { event = JSON.parse(audit.details_json); } catch { return false; }
  return Boolean(event && typeof event === "object" && !Array.isArray(event)
    && event.workflow === "proposal_lifecycle/v1" && event.action === "ready_to_send"
    && event.enquiry_id === expected.enquiryId
    && event.proposal_document_id === expected.documentId
    && event.opensolar_project_id === expected.opensolarProjectId
    && event.proposal_version === expected.proposalVersion
    && event.pdf_sha256 === expected.sha256
    && event.customer_message_sent === false
    && event.owner_authorized_delivery === true);
}

export async function commitProposalPackage(db, {
  statements, enquiryId, opensolarProjectId, proposalVersion,
  documentId, auditId, sha256, byteSize,
}) {
  const expected = {enquiryId,opensolarProjectId,proposalVersion,documentId,auditId,sha256,byteSize};
  const getOccupant = () => db.prepare(
    "SELECT id,sha256,byte_size FROM proposal_documents WHERE enquiry_id=? AND opensolar_project_id=? AND proposal_version=? LIMIT 1"
  ).bind(enquiryId,opensolarProjectId,proposalVersion).first();
  const verify = async () => {
    const [document,audit] = await Promise.all([
      db.prepare("SELECT id,sha256,byte_size FROM proposal_documents WHERE id=? AND enquiry_id=? LIMIT 1")
        .bind(documentId,enquiryId).first(),
      db.prepare("SELECT id,details_json FROM activity_events WHERE id=? AND enquiry_id=? AND event_type='proposal_lifecycle_recorded' LIMIT 1")
        .bind(auditId,enquiryId).first(),
    ]);
    return proposalPackageCommittedPairMatches(document,audit,expected);
  };
  try {
    await db.batch(statements);
  } catch (error) {
    // A concurrent unique-key winner is a conflict. A transport failure
    // after a committed write is recoverable only for our exact document+audit.
    const occupant = await getOccupant();
    if (occupant?.id === documentId && await verify()) return "created";
    if (occupant?.id && occupant.id !== documentId) return "duplicate";
    throw error;
  }
  // Even successful DB.batch metadata is not sufficient proof of the pair.
  if (await verify()) return "created";
  const occupant = await getOccupant();
  if (occupant?.id && occupant.id !== documentId) return "duplicate";
  throw new Error("proposal_pdf_and_approval_event_not_verified");
}
