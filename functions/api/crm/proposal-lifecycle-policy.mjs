export { matchingOwnerAttestedOpenSolarDraft } from "../../../crm/proposals/proposal-draft-prerequisite.mjs";
import {melbourneDateKey} from "../../melbourne-time.mjs";
import {melbourneDayBounds} from "./today-summary-policy.mjs";
const text = (value, max) => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean && clean.length <= max ? clean : null;
};
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function safeOpenSolarUrl(value) {
  const url = text(value, 500);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== "opensolar.com" && !host.endsWith(".opensolar.com")) return null;
    if (parsed.hash) return null;
    return parsed.toString();
  } catch { return null; }
}

export function parseProposalLifecycleInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Enter a valid proposal record." };
  const action = text(input.action, 32);
  if (action === "draft_saved") {
    const projectId = text(input.opensolar_project_id, 120);
    const version = text(input.proposal_version, 80);
    const projectUrl = safeOpenSolarUrl(input.proposal_url);
    const fingerprint = text(input.snapshot_fingerprint, 64);
    const source = text(input.source_reference, 200);
    const exceptions = input.exceptions === "" || input.exceptions == null ? "" : text(input.exceptions, 1500);
    const savedAt = text(input.saved_at, 40);
    if (!projectId || !/^[A-Za-z0-9][A-Za-z0-9._:-]{2,119}$/.test(projectId)) return { ok: false, error: "Enter the exact saved OpenSolar draft project ID." };
    if (!version || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(version)) return { ok: false, error: "Enter the exact saved draft version." };
    if (!projectUrl) return { ok: false, error: "Enter the actual HTTPS OpenSolar draft URL." };
    if (!fingerprint || !/^[a-f0-9]{64}$/i.test(fingerprint)) return { ok: false, error: "Prepare the current source-linked CRM case pack first." };
    if (!source || source.length < 8) return { ok: false, error: "Record where you personally checked that the OpenSolar draft was saved." };
    if (exceptions === null) return { ok: false, error: "Keep unresolved design, price or technical notes under 1,500 characters." };
    if (!savedAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/.test(savedAt)) {
      return { ok: false, error: "Record the observed OpenSolar save time as a valid UTC timestamp." };
    }
    const observed = Date.parse(savedAt);
    if (!Number.isFinite(observed) || observed > Date.now() + 5 * 60_000 || observed < Date.UTC(2020, 0, 1)) {
      return { ok: false, error: "The observed OpenSolar save time must be genuine and not in the future." };
    }
    if (input.owner_verified_draft !== true) return { ok: false, error: "Confirm that you personally checked this saved draft in OpenSolar." };
    return { ok: true, value: {
      action, opensolar_project_id: projectId, proposal_version: version,
      proposal_url: projectUrl, snapshot_fingerprint: fingerprint.toLowerCase(),
      source_reference: source, exceptions, saved_at: new Date(observed).toISOString(),
      owner_verified_draft: true,
    } };
  }
  if (action === "installer_review_recorded") {
    const projectId = text(input.opensolar_project_id, 120);
    const version = text(input.proposal_version, 80);
    const reviewer = text(input.qualified_reviewer_name, 150);
    const role = text(input.qualified_reviewer_role, 150);
    const source = text(input.review_source_reference, 250);
    const summary = text(input.review_summary, 1200);
    const reviewedAt = text(input.reviewed_at, 40);
    if (!projectId || !/^[A-Za-z0-9][A-Za-z0-9._:-]{2,119}$/.test(projectId)
      || !version || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(version)) {
      return { ok: false, error: "Choose the exact saved OpenSolar project ID and version for Class A review." };
    }
    if (!reviewer || reviewer.length < 5 || !role || role.length < 5
      || !source || source.length < 12 || !summary || summary.length < 20) {
      return { ok: false, error: "Record the named qualified Class A reviewer, their role, source reference and the actual technical and commercial review outcome." };
    }
    if (!reviewedAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(reviewedAt)
      || !Number.isFinite(Date.parse(reviewedAt)) || Date.parse(reviewedAt) > Date.now() + 5*60_000
      || Date.parse(reviewedAt) < Date.UTC(2020,0,1)) {
      return { ok: false, error: "Record when the actual Class A review was completed, using a valid UTC time." };
    }
    const checks = ["technical_design_checked","electrical_and_network_checked","equipment_and_availability_checked","price_and_rebates_checked"];
    if (checks.some(name => input[name] !== true) || input.owner_attested_review !== true) {
      return { ok: false, error: "A qualified Class A reviewer must have actually checked design, electrical/network, equipment availability and pricing/rebates before this review can be recorded." };
    }
    return { ok: true, value: {
      action, opensolar_project_id: projectId, proposal_version: version,
      qualified_reviewer_name: reviewer, qualified_reviewer_role: role,
      review_organisation: "Class A Energy Solutions", review_source_reference: source,
      review_summary: summary, reviewed_at: new Date(Date.parse(reviewedAt)).toISOString(),
      technical_design_checked: true, electrical_and_network_checked: true,
      equipment_and_availability_checked: true, price_and_rebates_checked: true,
      owner_attested_review: true,
    } };
  }
  if (action === "sent_confirmed") {
    const projectId = text(input.opensolar_project_id, 120);
    const version = text(input.proposal_version, 80);
    const messageId = text(input.sent_message_id, 200);
    if (!projectId || !/^[A-Za-z0-9][A-Za-z0-9._:-]{2,119}$/.test(projectId)) return { ok: false, error: "Enter the exact OpenSolar project ID." };
    if (!version || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(version)) return { ok: false, error: "Enter the exact proposal version." };
    if (!messageId || !/^[A-Za-z0-9._:-]{1,200}$/.test(messageId)) return { ok: false, error: "Choose a synced Sent-folder message." };
    if (input.owner_verified_pdf_match !== true) return { ok: false, error: "Confirm that the PDF in the Sent message is the exact recorded proposal file." };
    return { ok: true, value: { action, opensolar_project_id: projectId, proposal_version: version, sent_message_id: messageId, owner_verified_pdf_match: true } };
  }
  if (action !== "ready_to_send") return { ok: false, error: "Choose a supported proposal lifecycle action." };
  if (input.owner_authorized_delivery !== true) return { ok: false, error: "Confirm owner approval for the exact proposal package before marking it ready to send." };

  const projectId = text(input.opensolar_project_id, 120);
  const version = text(input.proposal_version, 80);
  const url = safeOpenSolarUrl(input.proposal_url);
  const filename = text(input.pdf_filename, 180);
  const hash = text(input.pdf_sha256, 64);
  const validUntil = text(input.valid_until, 10);
  const recipient = text(input.recipient_email, 254)?.toLowerCase() ?? null;
  const subject = text(input.covering_subject, 240);
  const message = text(input.covering_message, 3000);
  if (!projectId || !/^[A-Za-z0-9][A-Za-z0-9._:-]{2,119}$/.test(projectId)) return { ok: false, error: "Enter the exact OpenSolar project ID." };
  if (!version || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(version)) return { ok: false, error: "Enter the exact proposal version." };
  if (!url) return { ok: false, error: "Enter an HTTPS OpenSolar proposal link." };
  if (!filename || !/^[^\\/\r\n]+\.pdf$/i.test(filename)) return { ok: false, error: "Enter the exact PDF filename." };
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return { ok: false, error: "Enter the PDF SHA-256 checksum." };
  if (!validUntil || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil) || Number.isNaN(Date.parse(validUntil)) || new Date(validUntil).toISOString().slice(0, 10) !== validUntil) return { ok: false, error: "Enter the proposal validity date." };
  if (validUntil < melbourneDateKey()) return { ok: false, error: "This proposal has expired. Prepare the current OpenSolar version before delivery." };
  if (!recipient || !emailPattern.test(recipient)) return { ok: false, error: "Enter a valid customer email address." };
  if (!subject || /[\r\n]/.test(subject)) return { ok: false, error: "Enter the exact covering email subject." };
  if (!message || message.length < 20) return { ok: false, error: "Enter the reviewed covering email text." };
  if (!message.includes(url)) return { ok: false, error: "The covering email text must include the exact OpenSolar proposal link." };
  if (!/(?:no purchase obligation|no obligation to proceed|does not create (?:a )?purchase obligation)/i.test(message)) return { ok: false, error: "The covering email must say that receiving the proposal does not create a purchase obligation." };
  return { ok: true, value: {
    action, opensolar_project_id: projectId, proposal_version: version, proposal_url: url,
    pdf_filename: filename, pdf_sha256: hash.toLowerCase(), valid_until: validUntil,
    recipient_email: recipient, covering_subject: subject, covering_message: message,
    owner_authorized_delivery: true,
  } };
}

function canonicalEmailBody(value) {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
}

export function proposalSentMessageMatches(message, proposal, authorizedMailbox) {
  const expectedSender = typeof authorizedMailbox === "string" ? authorizedMailbox.trim().toLowerCase() : "";
  if (!expectedSender || !emailPattern.test(expectedSender)) return false;
  if (!message || !proposal || String(message.folder_id ?? "").toUpperCase() !== "SENT") return false;
  if (typeof message.from_email !== "string" || message.from_email.trim().toLowerCase() !== expectedSender) return false;
  let recipients;
  let attachments;
  try {
    recipients = JSON.parse(message.to_json ?? "[]");
    attachments = JSON.parse(message.attachments_json ?? "[]");
  } catch { return false; }
  if (!Array.isArray(recipients) || recipients.length !== 1 || !Array.isArray(attachments)) return false;
  const recipient = String(recipients[0]?.mail_address ?? "").trim().toLowerCase();
  if (recipient !== String(proposal.recipient_email ?? "").trim().toLowerCase()) return false;
  if (message.subject !== proposal.covering_subject) return false;
  if (!canonicalEmailBody(proposal.covering_message)
      || canonicalEmailBody(message.body_text) !== canonicalEmailBody(proposal.covering_message)) return false;
  if (!message.body_text.includes(proposal.proposal_url)) return false;
  return attachments.some(file => !file?.is_inline && file?.filename === proposal.pdf_filename);
}

// A matching Lark Sent record must also prove that the owner authorised
// this exact version BEFORE sending, and that it was sent while still valid.
// Compare instants, not locale-formatted strings or the time of mailbox sync.
export function proposalSentChronologyMatches(message, proposal) {
  if (!message || !proposal || proposal.action !== "ready_to_send"
      || proposal.owner_authorized_delivery !== true
      || proposal.customer_message_sent !== false) return false;
  const approvedAt = proposal.recorded_at;
  const sentAt = message.received_at;
  const validUntil = proposal.valid_until;
  const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
  if (typeof approvedAt !== "string" || !instant.test(approvedAt)
      || typeof sentAt !== "string" || !instant.test(sentAt)
      || typeof validUntil !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return false;
  const approvedMs = Date.parse(approvedAt);
  const sentMs = Date.parse(sentAt);
  const expiresMs = Date.parse(melbourneDayBounds(new Date(validUntil + "T12:00:00Z")).end) - 1;
  if (![approvedMs,sentMs,expiresMs].every(Number.isFinite)
      || melbourneDateKey(new Date(expiresMs)) !== validUntil) return false;
  return sentMs >= approvedMs && sentMs <= expiresMs && sentMs <= Date.now() + 5 * 60_000;
}

export function extractProposalLifecycleEvent(detailsJson) {
  if (typeof detailsJson !== "string" || detailsJson.length > 8192) return null;
  try {
    const details = JSON.parse(detailsJson);
    if (!details || details.workflow !== "proposal_lifecycle/v1" || !["draft_saved", "installer_review_recorded", "ready_to_send", "sent_confirmed"].includes(details.action)) return null;
    return details;
  } catch { return null; }
}


// One sent-mail message may be linked to only one proposal event. The activity_events primary key enforces this idempotency key.
export async function proposalSentEventId(messageId) {
  const value = typeof messageId === "string" ? messageId.trim() : "";
  if (!value || value.length > 200) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return `proposal_sent_${hex}`;
}

export async function proposalDraftEventId(enquiryId, projectId, version) {
  if (!/^[0-9a-f-]{36}$/i.test(enquiryId || "") || !projectId || !version) return null;
  const token = JSON.stringify([enquiryId, projectId, version]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return `proposal_draft_${hex}`;
}
