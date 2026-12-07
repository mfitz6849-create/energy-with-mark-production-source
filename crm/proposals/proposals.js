import { buildInternalProposalPreparationNote } from "./proposal-preparation.mjs";
import { buildManualOpenSolarWorksheet } from "./manual-opensolar-worksheet.mjs";
import { formatApprovedProposalCover, pendingAuthorizedProposalVersions, proposalAuthorizationStillValid } from "./proposal-delivery-assist.mjs";
import { matchingOwnerAttestedOpenSolarDraft } from "./proposal-draft-prerequisite.mjs";
import { matchingQualifiedProposalReview } from "./proposal-qualified-review.mjs";
import { exactEnquiryFromLocation, isIsolatedPagesPreviewHost } from "./proposal-direct-enquiry.mjs";
import {uniqueRecordedProposalContext} from "./exact-project-prefill.mjs";
const prepGenerateButton = document.querySelector("#owner-prep-generate");
const prepCopyButton = document.querySelector("#owner-prep-copy");
const prepStatus = document.querySelector("#owner-prep-status");
const prepNote = document.querySelector("#owner-prep-note");
const isolatedPreviewMode = isIsolatedPagesPreviewHost(window.location.hostname);
const directEnquiry = exactEnquiryFromLocation(window.location.search);
const previewBanner = document.querySelector("#proposal-preview-banner");
previewBanner.hidden = !isolatedPreviewMode;
const statusNode = document.querySelector("#proposal-status");
const enquirySelect = document.querySelector("#proposal-enquiry");
const resultNode = document.querySelector("#proposal-result");
const evidenceList = document.querySelector("#proposal-evidence-list");
const evidenceForm = document.querySelector("#proposal-evidence-form");
const directionForm = document.querySelector("#proposal-direction-form");
const checkButton = document.querySelector("#proposal-check");
const workHandoffStatus = document.querySelector("#work-handoff-status");
const workHandoffButton = document.querySelector("#work-handoff-prepare");
const workHandoffInstruction = document.querySelector("#work-handoff-instruction");
const workHandoffCopy = document.querySelector("#work-handoff-copy");
const manualWorksheetNode = document.querySelector("#manual-opensolar-worksheet");
const manualWorksheetCopy = document.querySelector("#manual-opensolar-worksheet-copy");
const lifecycleStatus = document.querySelector("#proposal-lifecycle-status");
const lifecycleList = document.querySelector("#proposal-lifecycle-list");
const proposalThreadReplies = document.querySelector("#proposal-thread-replies");
const versionForm = document.querySelector("#proposal-version-form");
const deliveryForm = document.querySelector("#proposal-delivery-form");
const draftForm = document.querySelector("#opensolar-draft-form");
const classAReviewForm = document.querySelector("#class-a-review-form");
const deliveryVersionSelect = document.querySelector("#proposal-delivery-version");
let selectedEnquiry = "";
let currentState = null;
let lifecycleRecords = [];
let lifecycleCanPrepare = false;
let lifecycleCanDraft = false;
let lifecycleCanContact = false;
let manualSnapshotFingerprint = null;
let readinessRequestSequence = 0;

// The exact OpenSolar project/version is taken from the stored, owner-authorised
// ready record, not retyped during Sent-folder confirmation.
deliveryVersionSelect.addEventListener("change", () => {
  let chosen = null;
  try { chosen = JSON.parse(deliveryVersionSelect.value); } catch { /* No selection. */ }
  deliveryForm.elements.namedItem("opensolar_project_id").value = chosen?.opensolar_project_id || "";
  deliveryForm.elements.namedItem("proposal_version").value = chosen?.proposal_version || "";
  setBusy(false);
});

const statusLabels = {
  ready_for_proposal: "Evidence complete for owner proposal preparation",
  preliminary_conditional_design_possible: "Conditional design only — unresolved items remain",
  needs_photos_or_evidence: "More evidence or verification is needed",
  needs_customer_direction: "Customer direction is not confirmed",
  needs_installer_technical_review: "Qualified installer review is needed",
  customer_waiting: "Customer wants to wait",
  alternative_assessment_needed: "Consider the different solution requested",
  customer_not_proceeding: "Enquiry is closed or customer declined",
};
const evidenceLabels = {
  verified: "Verified by owner",
  received_unverified: "Received — not yet verified",
  still_needed: "Still needed",
  installer_only: "Installer or qualified specialist only",
  not_required: "Not required for this scope",
};
const directionLabels = {
  formal_proposal: "Customer explicitly asked for a formal proposal",
  conditional_design: "Customer asked for an indicative, conditional design",
  wait: "Customer wants to wait",
  different_solution: "Customer asked to consider a different solution",
  declined: "Customer declined or chose no change",
};
const node = (tag, value, className) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value ?? "";
  return element;
};
function ownerAccessMessage(error, fallback = "The proposal workspace request failed.") {
  const message = error instanceof Error ? error.message : fallback;
  if (/^(owner access required|owner sign-in required)\.?$/i.test(message.trim())) {
    return "Owner access was not accepted. This browser session may be signed in with a different email. Select “Sign in to continue” and authenticate with the authorised owner email. Customer records remain unavailable until owner access succeeds.";
  }
  return message;
}
class OwnerAccessError extends Error {}
function showRequestError(target, error, fallback = "The proposal workspace request failed.") {
  target.className = "crm-status error";
  if (error instanceof OwnerAccessError) {
    const returnPath = ["/crm/", "/crm/proposals/", "/crm/communications/"].includes(window.location.pathname)
      ? window.location.pathname
      : "/crm/proposals/";
    const link = document.createElement("a");
    link.href = `/api/crm/owner-session?return=${encodeURIComponent(returnPath)}`;
    link.textContent = "Sign in to continue";
    target.replaceChildren(document.createTextNode(`${ownerAccessMessage(new Error("Owner access required."), fallback)} `), link);
    return;
  }
  target.textContent = error instanceof Error ? ownerAccessMessage(error, fallback) : fallback;
}
function setBusy(busy) {
  for (const button of document.querySelectorAll(".proposal-form button")) {
    const form = button.closest("form");
    const versionDraft = form === versionForm ? matchingOwnerAttestedOpenSolarDraft(lifecycleRecords, {
      opensolarProjectId: versionForm.elements.namedItem("opensolar_project_id").value.trim(),
      proposalVersion: versionForm.elements.namedItem("proposal_version").value.trim(),
      currentAssessment: currentState?.current_assessment,
    }) : null;
    const reviewDraft = form === classAReviewForm ? matchingOwnerAttestedOpenSolarDraft(lifecycleRecords, {
      opensolarProjectId: classAReviewForm.elements.namedItem("opensolar_project_id").value.trim(),
      proposalVersion: classAReviewForm.elements.namedItem("proposal_version").value.trim(),
      currentAssessment: currentState?.current_assessment,
    }) : null;
    const allowed = form === draftForm ? lifecycleCanDraft && Boolean(manualSnapshotFingerprint)
      : form === classAReviewForm ? lifecycleCanDraft && Boolean(reviewDraft)
      : form === versionForm ? lifecycleCanPrepare && Boolean(versionDraft)
      : form === deliveryForm ? lifecycleCanContact && Boolean(deliveryVersionSelect.value) : true;
    button.disabled = busy || !selectedEnquiry || !allowed || isolatedPreviewMode;
  }
  checkButton.disabled = busy || !selectedEnquiry;
  prepGenerateButton.disabled = busy || !selectedEnquiry || !currentState;
  workHandoffButton.disabled = busy || !selectedEnquiry || isolatedPreviewMode;
}
function setMessage(message, error = false) {
  statusNode.className = error ? "crm-status error" : "crm-status";
  statusNode.textContent = message;
}
async function requestJson(url, options) {
  const response = await fetch(url, { cache: "no-store", headers: { accept: "application/json", ...(options?.headers || {}) }, ...options });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.toLowerCase().includes("application/json")
    ? await response.json().catch(() => ({}))
    : {};
  const ownerDenied = /^(owner access required|owner sign-in required)\.?$/i.test(String(body.error || "").trim());
  if (response.status === 401 || response.redirected || ownerDenied) throw new OwnerAccessError("Owner sign-in required.");
  if (!response.ok) throw new Error(body.error || "The proposal workspace request failed.");
  return body;
}
async function loadCandidates() {
  try {
    const body = await requestJson("/api/crm/proposal-candidates");
    enquirySelect.replaceChildren(new Option("Choose an active enquiry", ""));
    for (const item of body.items || []) {
      const label = [item.reference, item.name, item.stage].filter(Boolean).join(" · ");
      enquirySelect.append(new Option(label, item.id));
    }
    setMessage(`${(body.items || []).length} active enquiries available for owner review.`);
    if (!body.items?.length) setMessage("No active enquiries are available for proposal review.");
  } catch (error) {
    enquirySelect.replaceChildren(new Option("Enquiries unavailable", ""));
    if (!directEnquiry || error instanceof OwnerAccessError) {
      showRequestError(statusNode, error, ownerAccessMessage(error, "Could not load proposal enquiries."));
    } else {
      // Preview deliberately denies a general customer listing. A direct ID can
      // still be attempted, but its GET must pass the normal signed owner and
      // synthetic-only Preview read policy before any data is displayed.
      setMessage("General enquiry listing unavailable. Checking only the exact linked enquiry under existing access rules.");
    }
  }
  if (directEnquiry) {
    const exists = Array.from(enquirySelect.options).some(option => option.value === directEnquiry);
    if (!exists) enquirySelect.add(new Option("Linked enquiry (owner verification required)", directEnquiry));
    enquirySelect.value = directEnquiry;
    selectedEnquiry = directEnquiry;
    await refreshState();
    document.dispatchEvent(new CustomEvent("ewm:proposal-enquiry-selected",{detail:{enquiryId:directEnquiry}}));
  }
}
function populateEvidenceChoices(keys) {
  const select = evidenceForm.elements.namedItem("evidence_key");
  select.replaceChildren(new Option("Choose an item", ""));
  for (const [key, label] of Object.entries(keys || {})) select.append(new Option(label, key));
  const status = evidenceForm.elements.namedItem("status");
  status.replaceChildren(new Option("Choose a status", ""));
  for (const [key, label] of Object.entries(evidenceLabels)) status.append(new Option(label, key));
}
function renderState(state) {
  currentState = state;
  manualSnapshotFingerprint = null;
  manualWorksheetNode.value = "";
  manualWorksheetCopy.disabled = true;
  workHandoffInstruction.value = "";
  workHandoffCopy.disabled = true;
  prepNote.value = "";
  prepCopyButton.disabled = true;
  prepStatus.textContent = "Current CRM readiness loaded. Generate a private note; no record will change.";
  resultNode.replaceChildren();
  const status = state.readiness?.status || "needs_photos_or_evidence";
  resultNode.append(node("h3", statusLabels[status] || "Readiness needs review", `proposal-status ${status}`));
  if (state.current_assessment) {
    resultNode.append(node("p", `Assessment confirmed in Sent: ${new Date(state.current_assessment.sent_at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne"})} · report ${state.current_assessment.report_sha256.slice(0, 12)}…`, "crm-meta"));
  } else {
    resultNode.append(node("p", "No current assessment is confirmed in the Sent folder. Formal proposal authority remains blocked.", "crm-meta"));
  }
  for (const reason of state.readiness?.reasons || []) resultNode.append(node("p", reason.replaceAll("_", " "), "crm-meta"));
  const attachments = Array.isArray(state.inbound_attachments) ? state.inbound_attachments : [];
  if (attachments.length) {
    resultNode.append(node("h4", "Matched customer email attachments — owner review required"));
    resultNode.append(node("p", "Files remain in Lark Mail. Open a file to review it; no evidence is treated as usable or verified until you check it.", "crm-meta"));
    const incoming = document.createElement("ul");
    for (const attachment of attachments) {
      const item = document.createElement("li");
      const label = [attachment.filename, attachment.subject, attachment.received_at].filter(Boolean).join(" · ");
      item.append(node("strong", label));
      const download = document.createElement("a");
      download.href = `/api/crm/communications/attachment?message_id=${encodeURIComponent(attachment.message_id)}&attachment_id=${encodeURIComponent(attachment.attachment_id)}`;
      download.textContent = "Open attachment from Lark";
      download.target = "_blank";
      download.rel = "noopener noreferrer";
      const record = node("button", "Prepare received-evidence record");
      record.type = "button";
      record.addEventListener("click", () => {
        evidenceForm.elements.namedItem("source_reference").value = `Lark:${attachment.message_id}:${attachment.attachment_id}`.slice(0, 200);
        evidenceForm.elements.namedItem("status").value = "received_unverified";
        evidenceForm.elements.namedItem("owner_note").value = "Customer email attachment recorded as received; contents and suitability have not been verified.";
        evidenceForm.scrollIntoView({ behavior: "smooth", block: "center" });
        evidenceForm.elements.namedItem("evidence_key").focus();
        setMessage("Attachment source and unverified status are filled in. Choose its evidence type and save the checklist record.");
      });
      item.append(document.createTextNode(" "), download, document.createTextNode(" "), record);
      incoming.append(item);
    }
    resultNode.append(incoming);
  }
  const evidenceByKey = new Map((state.evidence || []).map(entry => [entry.evidence_key, entry]));
  const rows = document.createElement("ul");
  rows.className = "proposal-evidence-list";
  for (const [key, label] of Object.entries(state.evidence_keys || {})) {
    const entry = evidenceByKey.get(key);
    const row = document.createElement("li");
    row.append(node("strong", label), document.createTextNode(` — ${entry ? evidenceLabels[entry.status] || entry.status : "Not reviewed"}`));
    if (entry?.source_reference) row.append(node("small", `Source: ${entry.source_reference}`));
    if (entry?.owner_note) row.append(node("small", entry.owner_note));
    rows.append(row);
  }
  evidenceList.replaceChildren(...rows.children);
  populateEvidenceChoices(state.evidence_keys);
  const emailSelect = directionForm.elements.namedItem("email_source");
  emailSelect.replaceChildren(new Option("Choose a synced email", ""));
  for (const source of state.mail_sources || []) {
    const text = [source.received_at, source.from_name, source.subject].filter(Boolean).join(" · ");
    emailSelect.append(new Option(text, source.message_id));
  }
}
function renderProposalThreadReplies(messages) {
  const items = (Array.isArray(messages) ? messages : []).map(message => {
    const item = document.createElement("li");
    const received = message.received_at ? new Date(message.received_at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne"}) : "Date not recorded";
    item.append(node("strong", received + " · " + (message.subject || "Customer reply")));
    if (message.link_status === "linked" && message.opensolar_project_id && message.proposal_version) {
      item.append(node("small", "Exact sent thread match: OpenSolar project " + message.opensolar_project_id + ", version " + message.proposal_version + "."));
    } else {
      item.append(node("small", "This email thread contains more than one sent proposal version; no version was inferred."));
    }
    const link = document.createElement("a");
    link.href = "/crm/communications/";
    link.textContent = "Review in Communications Centre";
    item.append(link);
    return item;
  });
  proposalThreadReplies.replaceChildren(...(items.length ? items : [node("li", "No synced Inbox replies are linked to a recorded proposal email thread.")]));
}
function renderLifecycle(data) {
  lifecycleRecords = Array.isArray(data.lifecycle) ? data.lifecycle : [];
  const priorVersion = deliveryVersionSelect.value;
  deliveryVersionSelect.replaceChildren(new Option("Choose an authorised unsent version", ""));
  for (const pkg of pendingAuthorizedProposalVersions(lifecycleRecords)) {
    // Do not surface legacy owner-ready records that bypassed the saved-draft
    // stage or refer to a previous assessment.
    const originalDraft = matchingOwnerAttestedOpenSolarDraft(lifecycleRecords, {
      opensolarProjectId: pkg.opensolar_project_id,
      proposalVersion: pkg.proposal_version,
      currentAssessment: currentState?.current_assessment,
    });
    const qualifiedReview = originalDraft && matchingQualifiedProposalReview(lifecycleRecords, {
      opensolarProjectId: pkg.opensolar_project_id,
      proposalVersion: pkg.proposal_version,
      assessment: currentState?.current_assessment,
      savedDraft: originalDraft,
    });
    const approval = lifecycleRecords.find(item => item.action === "ready_to_send"
      && item.opensolar_project_id === pkg.opensolar_project_id
      && item.proposal_version === pkg.proposal_version);
    if (!approval || !Number.isFinite(Date.parse(approval.recorded_at))) continue;
    deliveryVersionSelect.add(new Option(`${pkg.opensolar_project_id} · ${pkg.proposal_version}`, JSON.stringify(pkg)));
  }
  if ([...deliveryVersionSelect.options].some(option => option.value === priorVersion)) {
    deliveryVersionSelect.value = priorVersion;
  }
  deliveryForm.elements.namedItem("opensolar_project_id").value = "";
  deliveryForm.elements.namedItem("proposal_version").value = "";
  // Do not ask for already recorded exact project/version twice. Prefill only if a
  // single current-assessment-matched, owner-attested draft exists. Never infer a
  // qualified review, price, technical clearance, owner approval or actual delivery.
  const known=uniqueRecordedProposalContext(lifecycleRecords,currentState?.current_assessment);
  if(known){
    const pair=[["opensolar_project_id",known.opensolar_project_id],["proposal_version",known.proposal_version]];
    for(const [name,value] of pair){
      const classA=classAReviewForm.elements.namedItem(name);
      if(classA&&!classA.value.trim())classA.value=value;
      const final=versionForm.elements.namedItem(name);
      if(known.qualified_review_recorded&&final&&!final.value.trim())final.value=value;
    }
  }
  const recipient = versionForm.elements.namedItem("recipient_email");
  recipient.value = data.recipient_email || "";
  const sentSelect = deliveryForm.elements.namedItem("sent_message_id");
  sentSelect.replaceChildren(new Option("Choose a synced Sent email", ""));
  for (const message of data.sent_messages || []) {
    const label = [message.sent_at, message.subject].filter(Boolean).join(" · ");
    sentSelect.append(new Option(label, message.message_id));
  }
  const items = [];
  for (const record of lifecycleRecords) {
    const sent = record.action === "sent_confirmed";
    const item = document.createElement("li");
    const title = record.action === "draft_saved" ? "Owner-recorded OpenSolar draft (provider not independently verified)" : record.action === "installer_review_recorded" ? "Owner-recorded qualified Class A review (source evidence required)" : sent ? "Sent-folder delivery confirmed" : "Ready for owner delivery";
    item.append(node("strong", `${title} · ${record.opensolar_project_id} · ${record.proposal_version}`));
    item.append(node("small", record.action === "draft_saved"
      ? `Observed saved draft: ${record.saved_at || "not recorded"} · source: ${record.source_reference || "not recorded"} · owner attestation only, no provider/API verification or customer send`
      : `${record.recorded_at ? new Date(record.recorded_at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne"}) : "Date not recorded"} · ${record.pdf_filename || ""} · SHA-256 ${record.pdf_sha256 || ""}`));
    if (record.action === "draft_saved" && record.exceptions) item.append(node("small", "Open checks: " + record.exceptions));
    if (record.action === "installer_review_recorded") item.append(node("small", `Reviewer: ${record.qualified_reviewer_name || "unknown"} · ${record.qualified_reviewer_role || "role not recorded"} · source: ${record.review_source_reference || "source missing"} · owner attestation only; no independent Class A API verification`));
    if (record.proposal_document_id) {
      const fileLink = document.createElement("a");
      fileLink.href = `/api/crm/proposal-document?id=${encodeURIComponent(record.proposal_document_id)}`;
      fileLink.textContent = "Download exact owner-reviewed proposal PDF";
      item.append(fileLink);
    }
    if (record.action === "ready_to_send" && record.recipient_email && record.covering_subject && record.covering_message) {
      item.append(node("small", `Authorized package for ${record.recipient_email} · Subject: ${record.covering_subject}`));
      if (!proposalAuthorizationStillValid(record)) {
        item.append(node("small", "This proposal has expired or lacks a valid expiry date. Do not send or reuse this PDF. Obtain a renewed OpenSolar version and owner approval."));
      } else {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.textContent = "Copy exact covering email";
        copy.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(formatApprovedProposalCover(record));
            lifecycleStatus.textContent = "Exact approved cover copied. Attach the downloaded PDF and send manually in Lark Mail; no second CRM approval is required.";
          } catch {
            lifecycleStatus.textContent = "The covering email could not be copied. Check validity and permissions before using this package.";
          }
        });
        item.append(copy);
        item.append(node("pre", record.covering_message, "proposal-cover-copy"));
        item.append(node("small", "This action authorizes this exact package. Delivery is manual in Lark Mail in this release; the CRM has not sent it."));
      }
    }
    if (record.proposal_url) {
      try {
        const url = new URL(record.proposal_url);
        if (url.protocol === "https:" && (url.hostname === "opensolar.com" || url.hostname.endsWith(".opensolar.com"))) {
          const link = document.createElement("a");
          link.href = url.toString();
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "Open recorded OpenSolar proposal";
          item.append(link);
        }
      } catch { /* Do not turn a malformed stored URL into a link. */ }
    }
    if (sent) item.append(node("small", `Sent message: ${record.sent_message_id || "unknown"} · ${record.sent_at || "time unavailable"}`));
    items.push(item);
  }
  lifecycleList.replaceChildren(...(items.length ? items : [node("li", "No proposal versions recorded for this enquiry.")]));
  renderProposalThreadReplies(data.proposal_thread_replies);
  const canContact = data.contact_permitted === true;
  lifecycleCanPrepare = canContact && data.readiness?.status === "ready_for_proposal";
  lifecycleCanDraft = canContact && ["ready_for_proposal", "preliminary_conditional_design_possible"].includes(data.readiness?.status);
  lifecycleCanContact = canContact && data.readiness?.status === "ready_for_proposal";
  deliveryVersionSelect.disabled = isolatedPreviewMode || !lifecycleCanContact || deliveryVersionSelect.options.length < 2;
  if (deliveryVersionSelect.value) deliveryVersionSelect.dispatchEvent(new Event("change"));
  lifecycleStatus.className = canContact ? "crm-status" : "crm-status error";
  lifecycleStatus.textContent = canContact
    ? (data.readiness?.status === "ready_for_proposal"
      ? "Current evidence and formal customer authority are ready. First record a saved OpenSolar draft, then genuine qualified Class A design/pricing review for the SAME project and version, before owner approval. No email is sent."
      : "Proposal delivery is blocked until current assessment, formal customer authority and required evidence are ready.")
    : "Customer contact is blocked by consent or do-not-contact status.";
  for (const field of versionForm.elements) if (field.name && field.type !== "submit") field.disabled = !lifecycleCanPrepare;
  for (const field of deliveryForm.elements) if (field.name && field.type !== "submit") field.disabled = !lifecycleCanContact;
  setBusy(false);
}
async function refreshState() {
  if (!selectedEnquiry) {
    ++readinessRequestSequence;
    return;
  }
  // A later selection or a new refresh must supersede every older response.
  // Capture the exact ID rather than using a mutable selectedEnquiry mid-flight.
  const requestedEnquiry = selectedEnquiry;
  const requestSequence = ++readinessRequestSequence;
  const stillCurrent = () => selectedEnquiry === requestedEnquiry && requestSequence === readinessRequestSequence;
  setBusy(true);
  try {
    const [state, lifecycle] = await Promise.all([
      requestJson(`/api/crm/proposal-readiness?enquiry=${encodeURIComponent(requestedEnquiry)}`),
      requestJson(`/api/crm/proposal-lifecycle?enquiry=${encodeURIComponent(requestedEnquiry)}`),
    ]);
    if (!stillCurrent()) return;
    if (state.enquiry_id !== requestedEnquiry) throw new Error("CRM readiness was returned for a different enquiry.");
    renderState(state);
    renderLifecycle(lifecycle);
  } catch (error) {
    if (!stillCurrent()) return;
    showRequestError(resultNode, error, ownerAccessMessage(error, "Could not load proposal readiness."));
    showRequestError(lifecycleStatus, error, ownerAccessMessage(error, "Could not load proposal lifecycle."));
    currentState = null;
    lifecycleRecords = [];
    lifecycleCanPrepare = false;
    lifecycleCanDraft = false;
    lifecycleCanContact = false;
    manualSnapshotFingerprint = null;
    manualWorksheetNode.value = "";
    manualWorksheetCopy.disabled = true;
    deliveryVersionSelect.replaceChildren(new Option("Proposal versions unavailable", ""));
    deliveryVersionSelect.disabled = true;
    deliveryForm.elements.namedItem("opensolar_project_id").value = "";
    deliveryForm.elements.namedItem("proposal_version").value = "";
  } finally {
    if (stillCurrent()) setBusy(false);
  }
}

prepGenerateButton.addEventListener("click", async () => {
  if (!selectedEnquiry) return;
  const requestedEnquiry = selectedEnquiry;
  const requestSequence = readinessRequestSequence;
  prepGenerateButton.disabled = true;
  prepNote.value = "";
  prepCopyButton.disabled = true;
  prepStatus.textContent = "Reading current proposal evidence without saving or sending anything…";
  try {
    const state = await requestJson(`/api/crm/proposal-readiness?enquiry=${encodeURIComponent(requestedEnquiry)}`);
    if (requestedEnquiry !== selectedEnquiry || requestSequence !== readinessRequestSequence) return;
    if (state.enquiry_id !== requestedEnquiry) throw new Error("The returned case does not match the selected enquiry.");
    const note = buildInternalProposalPreparationNote(state);
    prepNote.value = note.text;
    prepCopyButton.disabled = false;
    prepStatus.textContent = note.ready_for_formal_proposal
      ? "Internal preparation note ready. Source evidence and owner approval still require review; nothing was sent."
      : "Internal missing-evidence note ready. Formal proposal remains blocked; nothing was sent.";
  } catch (error) {
    if (requestedEnquiry === selectedEnquiry && requestSequence === readinessRequestSequence) {
      showRequestError(prepStatus, error, "The preparation note could not be created.");
    }
  } finally {
    if (requestedEnquiry === selectedEnquiry && requestSequence === readinessRequestSequence) {
      prepGenerateButton.disabled = !selectedEnquiry;
    }
  }
});
prepCopyButton.addEventListener("click", async () => {
  if (!prepNote.value) return;
  try {
    await navigator.clipboard.writeText(prepNote.value);
    prepStatus.textContent = "Internal preparation note copied. It has not been sent or saved.";
  } catch {
    prepStatus.textContent = "Clipboard unavailable. Select and copy the private note above.";
  }
});
workHandoffButton.addEventListener("click", async () => {
  if (!selectedEnquiry) return;
  const requestedEnquiry = selectedEnquiry;
  const requestSequence = readinessRequestSequence;
  workHandoffButton.disabled = true;
  workHandoffStatus.className = "crm-status";
  workHandoffStatus.textContent = "Rechecking current readiness before preparing the handoff…";
  workHandoffInstruction.value = "";
  workHandoffCopy.disabled = true;
  manualWorksheetNode.value = "";
  manualWorksheetCopy.disabled = true;
  manualSnapshotFingerprint = null;
  try {
    const readiness = await requestJson(`/api/crm/proposal-readiness?enquiry=${encodeURIComponent(requestedEnquiry)}`);
    if (selectedEnquiry !== requestedEnquiry || requestSequence !== readinessRequestSequence) return;
    if (readiness.enquiry_id !== requestedEnquiry) throw new Error("Readiness belongs to a different enquiry.");
    const status = readiness.readiness?.status;
    if (!["ready_for_proposal", "preliminary_conditional_design_possible"].includes(status)) {
      throw new Error(`OpenSolar handoff is not available: ${(readiness.readiness?.reasons || [status || "readiness unavailable"]).join(", ")}.`);
    }
    const packet = await requestJson(`/api/crm/proposal-package?enquiry=${encodeURIComponent(requestedEnquiry)}`);
    if (selectedEnquiry !== requestedEnquiry || requestSequence !== readinessRequestSequence) return;
    if (packet.case?.enquiry_id !== requestedEnquiry) throw new Error("Case pack belongs to a different enquiry.");
    const handoff = packet.work_handoff;
    if (packet.schema !== "energy-with-mark.opensolar-case-pack" || !/^[a-f0-9]{64}$/i.test(String(handoff?.snapshot_fingerprint || ""))
      || handoff?.mode !== "owner_started_work_task" || handoff?.work_task_created !== false
      || typeof handoff?.task_prompt !== "string" || !handoff.task_prompt.trim()) {
      throw new Error("The case pack did not pass its handoff integrity checks.");
    }
    const worksheet = buildManualOpenSolarWorksheet(packet);
    const content = JSON.stringify(packet, null, 2);
    if (new TextEncoder().encode(content).byteLength > 120_000) throw new Error("The case pack exceeds its download limit.");
    const blobUrl = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = `ewm-opensolar-${String(packet.case?.reference || "case").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
    workHandoffInstruction.value = handoff.task_prompt;
    workHandoffCopy.disabled = false;
    manualWorksheetNode.value = worksheet.text;
    manualWorksheetCopy.disabled = false;
    manualSnapshotFingerprint = worksheet.snapshot_fingerprint;
    setBusy(false);
    workHandoffStatus.textContent = "Private OpenSolar case pack and input worksheet prepared. Copy the worksheet to assist with a manual OpenSolar draft, or use the separate Work instruction if you choose. No Work task was created and no OpenSolar project was changed. No provider contact or customer send occurred.";
  } catch (error) {
    if (selectedEnquiry === requestedEnquiry && requestSequence === readinessRequestSequence) showRequestError(workHandoffStatus, error, ownerAccessMessage(error, "The OpenSolar handoff could not be prepared."));
  } finally {
    if (requestedEnquiry === selectedEnquiry && requestSequence === readinessRequestSequence) {
      workHandoffButton.disabled = !selectedEnquiry || isolatedPreviewMode;
    }
  }
});
workHandoffCopy.addEventListener("click", async () => {
  if (!workHandoffInstruction.value) return;
  try {
    await navigator.clipboard.writeText(workHandoffInstruction.value);
    workHandoffStatus.textContent = "Work instruction copied. Attach the downloaded case pack when starting the owner task.";
  } catch {
    workHandoffStatus.textContent = "Clipboard access is unavailable. Select and copy the Work instruction above.";
  }
});
manualWorksheetCopy.addEventListener("click", async () => {
  if (!manualWorksheetNode.value || isolatedPreviewMode) return;
  try {
    await navigator.clipboard.writeText(manualWorksheetNode.value);
    workHandoffStatus.textContent = "Internal OpenSolar worksheet copied. It has not been sent and no proposal or design was created.";
  } catch {
    workHandoffStatus.textContent = "Clipboard unavailable. Select and copy the private worksheet text above.";
  }
});
enquirySelect.addEventListener("change", async () => {
  selectedEnquiry = enquirySelect.value;
  ++readinessRequestSequence;
  ++projectMilestoneRequestSequence;
  // A proposal file/URL, saved draft or sent receipt must never carry over to another enquiry.
  versionForm.reset();
  deliveryForm.reset();
  draftForm.reset();
  classAReviewForm.reset();
  // A source reference, owner note or customer quotation belongs to one enquiry.
  evidenceForm.reset();
  directionForm.reset();
  directionForm.elements.namedItem("channel").value = "call";
  directionForm.querySelector(".direction-call-source").hidden = false;
  directionForm.querySelector(".direction-email-source").hidden = true;
  proposalHashInput.value = "";
  projectMilestoneEvents = [];
  handoverDocumentRows = [];
  handoverStorageConsent = false;
  handoverDocumentList.replaceChildren(node("p", "Choose a customer to check handover permissions."));
  handoverPackageForm.querySelector("button[type=submit]").disabled = true;
  manualSnapshotFingerprint = null;
  manualWorksheetNode.value = "";
  manualWorksheetCopy.disabled = true;
  workHandoffInstruction.value = "";
  workHandoffCopy.disabled = true;
  prepNote.value = "";
  prepCopyButton.disabled = true;
  prepStatus.textContent = "Select an enquiry and check readiness.";
  currentState = null;
  resultNode.replaceChildren();
  evidenceList.replaceChildren(node("li", selectedEnquiry ? "Loading evidence checklist…" : "Select an enquiry to load its checklist."));
  setBusy(true);
  if (selectedEnquiry) await refreshState();
  else setBusy(false);
  void loadProjectMilestones();
});
checkButton.addEventListener("click", refreshState);
directionForm.elements.namedItem("channel").addEventListener("change", event => {
  const isEmail = event.target.value === "email";
  directionForm.querySelector(".direction-call-source").hidden = isEmail;
  directionForm.querySelector(".direction-email-source").hidden = !isEmail;
});
evidenceForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!selectedEnquiry) return;
  const requestedEnquiry = selectedEnquiry;
  const requestSequence = readinessRequestSequence;
  setBusy(true);
  const values = Object.fromEntries(new FormData(evidenceForm));
  try {
    await requestJson("/api/crm/proposal-evidence", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ enquiry_id: requestedEnquiry, ...values }),
    });
    if (selectedEnquiry !== requestedEnquiry || requestSequence !== readinessRequestSequence) return;
    evidenceForm.reset();
    setMessage("Evidence status saved to the internal CRM timeline; no message was sent.");
    await refreshState();
  } catch (error) {
    if (selectedEnquiry !== requestedEnquiry || requestSequence !== readinessRequestSequence) return;
    showRequestError(statusNode, error, ownerAccessMessage(error, "Could not save proposal evidence."));
    setBusy(false);
  }
});
directionForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!selectedEnquiry) return;
  const requestedEnquiry = selectedEnquiry;
  const requestSequence = readinessRequestSequence;
  setBusy(true);
  const values = Object.fromEntries(new FormData(directionForm));
  const channel = values.channel;
  const payload = {
    enquiry_id: requestedEnquiry,
    direction: values.direction,
    channel,
    source_reference: channel === "email" ? values.email_source : values.call_source,
    customer_words: values.customer_words,
    owner_note: values.owner_note,
    reminder_agreed: directionForm.elements.namedItem("reminder_agreed").checked,
    reminder_trigger: values.reminder_trigger || "",
    reminder_local_at: values.reminder_local_at || "",
    reminder_time_zone: values.reminder_time_zone || "",
  };
  try {
    await requestJson("/api/crm/proposal-readiness", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (selectedEnquiry !== requestedEnquiry || requestSequence !== readinessRequestSequence) return;
    directionForm.reset();
    directionForm.elements.namedItem("channel").value = "call";
    directionForm.querySelector(".direction-call-source").hidden = false;
    directionForm.querySelector(".direction-email-source").hidden = true;
    setMessage("Customer direction saved internally; no message or reminder was sent or scheduled.");
    await refreshState();
  } catch (error) {
    if (selectedEnquiry !== requestedEnquiry || requestSequence !== readinessRequestSequence) return;
    showRequestError(statusNode, error, ownerAccessMessage(error, "Could not save customer direction."));
    setBusy(false);
  }
});
async function submitLifecycle(form, payload, successText, expectedEnquiry = selectedEnquiry) {
  // Never allow a delayed file read or earlier owner action to be applied to
  // another customer selected while the request was being prepared.
  if (!selectedEnquiry || selectedEnquiry !== expectedEnquiry) return;
  const requestSequence = readinessRequestSequence;
  setBusy(true);
  try {
    await requestJson("/api/crm/proposal-lifecycle", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ enquiry_id: expectedEnquiry, ...payload }),
    });
    if (selectedEnquiry !== expectedEnquiry || requestSequence !== readinessRequestSequence) return;
    form.reset();
    setMessage(successText);
    await refreshState();
  } catch (error) {
    if (selectedEnquiry !== expectedEnquiry || requestSequence !== readinessRequestSequence) return;
    showRequestError(lifecycleStatus, error, ownerAccessMessage(error, "Could not save proposal lifecycle record."));
    setBusy(false);
  }
}
draftForm.addEventListener("submit", event => {
  event.preventDefault();
  if (!selectedEnquiry || !lifecycleCanDraft || !manualSnapshotFingerprint || isolatedPreviewMode) return;
  const values = Object.fromEntries(new FormData(draftForm));
  if (!values.saved_local_at) {
    showRequestError(lifecycleStatus, new Error("Enter the date/time you verified the saved OpenSolar draft."));
    return;
  }
  const observed = new Date(String(values.saved_local_at));
  if (!Number.isFinite(observed.getTime())) {
    showRequestError(lifecycleStatus, new Error("Enter a valid save-observation time."));
    return;
  }
  delete values.saved_local_at;
  values.saved_at = observed.toISOString();
  values.snapshot_fingerprint = manualSnapshotFingerprint;
  values.owner_verified_draft = draftForm.elements.namedItem("owner_verified_draft").checked;
  void submitLifecycle(draftForm, { action: "draft_saved", ...values }, "Owner-observed OpenSolar draft reference recorded internally. No design, price or customer delivery was approved, and no OpenSolar API action was performed.");
});

// Only the exact saved, owner-attested OpenSolar project/version can become
// eligible for an owner-ready package. Fields stay editable to select a draft.
for (const field of ["opensolar_project_id", "proposal_version"]) {
  versionForm.elements.namedItem(field).addEventListener("input", () => setBusy(false));
}
for (const field of ["opensolar_project_id", "proposal_version"]) {
  classAReviewForm.elements.namedItem(field).addEventListener("input", () => setBusy(false));
}
classAReviewForm.addEventListener("submit", event => {
  event.preventDefault();
  const requestedEnquiry=selectedEnquiry;
  const fields=Object.fromEntries(new FormData(classAReviewForm));
  const draft=matchingOwnerAttestedOpenSolarDraft(lifecycleRecords,{
    opensolarProjectId: String(fields.opensolar_project_id || "").trim(),
    proposalVersion: String(fields.proposal_version || "").trim(),
    currentAssessment: currentState?.current_assessment,
  });
  if (!requestedEnquiry || !lifecycleCanDraft || !draft || isolatedPreviewMode) {
    setMessage("First record and verify the matching saved OpenSolar draft for the current assessment. No Class A review was recorded.",true);
    return;
  }
  const when=new Date(String(fields.reviewed_local_at || ""));
  if (!Number.isFinite(when.getTime())) {
    setMessage("Record the genuine time the qualified Class A review took place.",true);
    return;
  }
  fields.reviewed_at=when.toISOString();
  delete fields.reviewed_local_at;
  for(const name of ["technical_design_checked","electrical_and_network_checked","equipment_and_availability_checked","price_and_rebates_checked","owner_attested_review"]) {
    fields[name]=classAReviewForm.elements.namedItem(name).checked;
  }
  void submitLifecycle(classAReviewForm,{action:"installer_review_recorded",...fields},
    "Owner-attested qualified Class A review source recorded. Independent provider verification is not claimed. No customer message was sent.",requestedEnquiry);
});
const proposalFileInput = versionForm.elements.namedItem("proposal_pdf");
const proposalHashInput = versionForm.elements.namedItem("pdf_sha256");
proposalFileInput.addEventListener("change", async () => {
  const file = proposalFileInput.files?.[0];
  const requestedEnquiry = selectedEnquiry;
  proposalHashInput.value = "";
  if (!file) return;
  if (file.size < 1 || file.size > 1_800_000 || file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    proposalHashInput.value = "";
    setMessage("Choose a PDF no larger than 1.8 MB.", true);
    return;
  }
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  if (selectedEnquiry !== requestedEnquiry || proposalFileInput.files?.[0] !== file) return;
  proposalHashInput.value = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
});
async function fileBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}
versionForm.addEventListener("submit", async event => {
  event.preventDefault();
  const requestedEnquiry = selectedEnquiry;
  const fileRequestSequence = readinessRequestSequence;
  if (!requestedEnquiry) return;
  const values = Object.fromEntries(new FormData(versionForm));
  const file = proposalFileInput.files?.[0];
  const matchingDraft=matchingOwnerAttestedOpenSolarDraft(lifecycleRecords, {
    opensolarProjectId: String(values.opensolar_project_id ?? "").trim(),
    proposalVersion: String(values.proposal_version ?? "").trim(),
    currentAssessment: currentState?.current_assessment,
  });
  if (!lifecycleCanPrepare || !matchingDraft) {
    setMessage("Record the matching saved OpenSolar draft and complete the current customer and proposal readiness checks. Class A formal review belongs after contract acceptance.", true);
    return;
  }
  if (!file || file.size > 1_800_000) {
    setMessage("Choose the exact OpenSolar proposal PDF (maximum 1.8 MB).", true);
    return;
  }
  values.pdf_base64 = await fileBase64(file);
  if (selectedEnquiry !== requestedEnquiry || fileRequestSequence !== readinessRequestSequence || proposalFileInput.files?.[0] !== file) return;
  delete values.proposal_pdf;
  values.pdf_filename = file.name;
  values.owner_authorized_delivery = versionForm.elements.namedItem("owner_authorized_delivery").checked;
  void submitLifecycle(versionForm, { action: "ready_to_send", ...values }, "Exact proposal, PDF and cover message are stored and authorized for manual delivery in Lark. No CRM send API was invoked; no second CRM approval is required.", requestedEnquiry);
});
deliveryForm.addEventListener("submit", event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(deliveryForm));
  values.owner_verified_pdf_match = deliveryForm.elements.namedItem("owner_verified_pdf_match").checked;
  void submitLifecycle(deliveryForm, { action: "sent_confirmed", ...values }, "Matching Sent-folder delivery recorded in the internal customer timeline.");
});

const projectMilestoneForm = document.querySelector("#project-milestone-form");
const projectMilestoneStatus = document.querySelector("#project-milestone-status");
const projectMilestoneList = document.querySelector("#project-milestone-list");
const handoverPackageForm = document.querySelector("#handover-package-form");
const handoverPackageStatus = document.querySelector("#handover-package-status");
const handoverDocumentList = document.querySelector("#handover-document-list");
let handoverDocumentRows = [];
let handoverStorageConsent = false;
let projectMilestoneRequestSequence = 0;
const projectOutcomeField = projectMilestoneForm.querySelector(".project-outcome-field");
const projectDateLabel = projectMilestoneForm.querySelector(".project-date-label");
const projectPaymentStatusField = projectMilestoneForm.querySelector(".final-payment-status-field");
const commissionEligibilityField = projectMilestoneForm.querySelector(".commission-eligibility-field");
const commissionStatusField = projectMilestoneForm.querySelector(".commission-status-field");
const commissionAmountField = projectMilestoneForm.querySelector(".commission-amount-field");
const exceptionResolutionField = projectMilestoneForm.querySelector(".exception-resolution-field");
const longTermCareFields = projectMilestoneForm.querySelectorAll(".long-term-care-field");
const reviewDestinationField = projectMilestoneForm.querySelector(".review-destination-field");
const acceptanceFields = projectMilestoneForm.querySelectorAll(".acceptance-field");
const driveFolderField = projectMilestoneForm.querySelector(".drive-folder-field");
const driveFilingGuidance = projectMilestoneForm.querySelector(".drive-filing-guidance");
let projectMilestoneEvents = [];
const projectExceptionActions = new Set(["project_cancellation_recorded", "project_dispute_recorded", "project_variation_referred", "installer_issue_referred"]);
function updateProjectExceptionResolution() {
  const action = projectMilestoneForm.elements.namedItem("action").value;
  const selector = projectMilestoneForm.elements.namedItem("resolves_event_id");
  const packageValue = projectMilestoneForm.elements.namedItem("proposal_package").value;
  let pkg = null;
  try { pkg = JSON.parse(packageValue); } catch { /* No selected package yet. */ }
  const same = pkg ? projectMilestoneEvents.filter(item => item.opensolar_project_id === pkg.opensolar_project_id && item.proposal_version === pkg.proposal_version) : [];
  const resolved = new Set(same.filter(item => item.action === "project_exception_resolved" && item.resolves_event_id).map(item => item.resolves_event_id));
  const open = same.filter(item => projectExceptionActions.has(item.action) && item.action !== "project_cancellation_recorded" && !resolved.has(item.id));
  selector.replaceChildren(new Option("Choose an open issue", ""));
  for (const item of open) selector.add(new Option(item.title + (item.recorded_at ? " · " + item.recorded_at.slice(0, 10) : ""), item.id));
  const needed = action === "project_exception_resolved";
  exceptionResolutionField.hidden = !needed;
  selector.required = needed;
  for (const field of longTermCareFields) {
    field.hidden = action !== "long_term_care_follow_up_recorded";
    const input = field.querySelector("select");
    if (input) input.required = action === "long_term_care_follow_up_recorded";
  }
  reviewDestinationField.hidden = action !== "customer_review_request_ready_recorded";
  projectMilestoneForm.elements.namedItem("review_destination_url").required = action === "customer_review_request_ready_recorded";
  for (const field of acceptanceFields) {
    field.hidden = action !== "customer_acceptance_recorded";
    const control = field.querySelector("input,select");
    if (control) control.required = action === "customer_acceptance_recorded";
  }
  driveFolderField.hidden = action !== "installer_handover_filed";
  driveFilingGuidance.hidden = action !== "installer_handover_filed";
  projectMilestoneForm.elements.namedItem("drive_folder_url").required = action === "installer_handover_filed";
  projectDateLabel.textContent = action === "customer_acceptance_recorded" ? "Verified customer acceptance date"
    : action === "installation_date_recorded" ? "Expected installation date"
    : action === "installation_outcome_confirmed" ? "Actual or replacement installation date, if known" : "Relevant date";
  projectMilestoneForm.elements.namedItem("event_date").required = action === "customer_acceptance_recorded"
    || action === "customer_handover_share_authorized_recorded" || action === "customer_handover_share_withdrawn_recorded";
}
function updateProjectPaymentStatus() {
  const action = projectMilestoneForm.elements.namedItem("action").value;
  const outcome = projectMilestoneForm.elements.namedItem("outcome").value;
  const needStatus = action === "final_payment_request_recorded"
    || (action === "installation_outcome_confirmed" && ["completed", "completed_with_issues"].includes(outcome));
  projectPaymentStatusField.hidden = !needStatus;
  projectMilestoneForm.elements.namedItem("payment_request_status").required = needStatus;
  const needCommission = action === "commission_payment_reconciled";
  commissionEligibilityField.hidden = !needCommission;
  commissionStatusField.hidden = !needCommission;
  commissionAmountField.hidden = !needCommission;
  projectMilestoneForm.elements.namedItem("commission_eligibility").required = needCommission;
  projectMilestoneForm.elements.namedItem("commission_status").required = needCommission;
  projectMilestoneForm.elements.namedItem("commission_amount_aud").required = needCommission && projectMilestoneForm.elements.namedItem("commission_status").value === "received";
  updateProjectExceptionResolution();
}
projectMilestoneForm.elements.namedItem("action").addEventListener("change", event => {
  const needOutcome = event.target.value === "installation_outcome_confirmed";
  projectOutcomeField.hidden = !needOutcome;
  projectMilestoneForm.elements.namedItem("outcome").required = needOutcome;
  projectDateLabel.textContent = event.target.value === "installation_date_recorded" ? "Expected installation date"
    : needOutcome ? "Actual or replacement installation date, if known" : "Relevant date";
  updateProjectPaymentStatus();
});
projectMilestoneForm.elements.namedItem("outcome").addEventListener("change", updateProjectPaymentStatus);
projectMilestoneForm.elements.namedItem("commission_status").addEventListener("change", updateProjectPaymentStatus);
projectMilestoneForm.elements.namedItem("proposal_package").addEventListener("change", updateProjectExceptionResolution);
function renderHandoverPackageDocuments() {
  let pkg = null;
  try { pkg = JSON.parse(handoverPackageForm.elements.namedItem("proposal_package").value || ""); } catch { /* No selected package. */ }
  const same = pkg ? projectMilestoneEvents.filter(item => item.opensolar_project_id === pkg.opensolar_project_id && item.proposal_version === pkg.proposal_version
    && ["customer_handover_share_authorized_recorded","customer_handover_share_withdrawn_recorded"].includes(item.action)) : [];
  const allowedPackage = same.at(-1)?.action === "customer_handover_share_authorized_recorded";
  handoverDocumentList.replaceChildren();
  if (!handoverStorageConsent || !allowedPackage) {
    handoverDocumentList.append(node("p", !handoverStorageConsent ? "Customer bill-storage permission is not active." : "A current sharing permission for this exact project version is required."));
    handoverPackageForm.querySelector("button[type=submit]").disabled = true; return;
  }
  const docs = handoverDocumentRows.filter(file => ["application/pdf","image/jpeg","image/png","image/webp"].includes(file.mime_type));
  if (!docs.length) handoverDocumentList.append(node("p", "No stored customer files are available for selection."));
  for (const file of docs) {
    const label = document.createElement("label"); const input = document.createElement("input");
    input.type = "checkbox"; input.name = "document_ids"; input.value = file.id;
    label.append(input, document.createTextNode(" " + file.filename + " · " + file.mime_type + " · " + file.byte_size + " bytes"));
    handoverDocumentList.append(label);
  }
  handoverPackageForm.querySelector("button[type=submit]").disabled = docs.length === 0;
}
handoverPackageForm.elements.namedItem("proposal_package").addEventListener("change", renderHandoverPackageDocuments);
async function loadProjectMilestones() {
  const requestedEnquiry = selectedEnquiry;
  const requestSequence = ++projectMilestoneRequestSequence;
  const stillCurrent = () => selectedEnquiry === requestedEnquiry && requestSequence === projectMilestoneRequestSequence;
  // Immediately clear the previous enquiry's file and permission state.
  projectMilestoneEvents = [];
  handoverDocumentRows = [];
  handoverStorageConsent = false;
  handoverDocumentList.replaceChildren(node("p", "Loading current customer document permissions…"));
  handoverPackageForm.querySelector("button[type=submit]").disabled = true;
  projectMilestoneList.replaceChildren(node("li", "Loading source-verified project milestones…"));
  projectMilestoneStatus.textContent = "";
  const packages = projectMilestoneForm.elements.namedItem("proposal_package");
  packages.replaceChildren(new Option("Choose a sent OpenSolar version", ""));
  handoverPackageForm.elements.namedItem("proposal_package").replaceChildren(new Option("Choose a sent OpenSolar version", ""));
  if (!selectedEnquiry) {
    projectMilestoneList.replaceChildren(node("li", "Select an enquiry to load project milestones."));
    return;
  }
  try {
    const data = await requestJson("/api/crm/project-milestones?enquiry_id=" + encodeURIComponent(requestedEnquiry));
    if (!stillCurrent()) return;
    const events = Array.isArray(data.milestones) ? data.milestones : [];
    projectMilestoneEvents = events;
    handoverStorageConsent = data.bill_storage_consent === true;
    handoverDocumentRows = Array.isArray(data.documents) ? data.documents : [];
    projectMilestoneList.replaceChildren();
    if (!events.length) projectMilestoneList.append(node("li", "No project milestones recorded."));
    const packageMap = new Map();
    for (const item of lifecycleRecords) {
      if (item.action !== "sent_confirmed" || !item.opensolar_project_id || !item.proposal_version) continue;
      const key = JSON.stringify({ opensolar_project_id: item.opensolar_project_id, proposal_version: item.proposal_version });
      packageMap.set(key, { opensolar_project_id: item.opensolar_project_id, proposal_version: item.proposal_version });
    }
    for (const item of events) {
      projectMilestoneList.append(node("li", (item.title || "Project milestone") +
        (item.proposal_version ? " · " + item.proposal_version : "") +
        (item.event_date ? " · " + item.event_date : "") +
        (item.outcome ? " · " + item.outcome.replaceAll("_", " ") : "") +
        (item.payment_request_status ? " · Class A payment request: " + item.payment_request_status.replaceAll("_", " ") : "") +
        (item.commission_eligibility ? " · Commission " + item.commission_eligibility.replaceAll("_", " ") + " / " + item.commission_status.replaceAll("_", " ") : "") +
        (item.commission_amount_aud ? " · AUD " + item.commission_amount_aud : "") +
        (item.care_horizon ? " · " + item.care_horizon.replaceAll("_", " ") + " care: " + item.care_reason.replaceAll("_", " ") : "") +
        (item.accepted_option ? " · selected option: " + item.accepted_option + " / " + item.acceptance_method.replaceAll("_", " ") : "") +
        (item.review_destination_url ? " · honest review invite scheduled" : ""))); 
      if (item.drive_folder_url) {
        const link = document.createElement("a");
        link.href = item.drive_folder_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open owner-reported Drive folder link";
        projectMilestoneList.lastElementChild.append(document.createTextNode(" · "), link);
      }
    }
    for (const [key, item] of packageMap) {
      packages.add(new Option(item.opensolar_project_id + " · " + item.proposal_version, key));
      if (events.some(event => event.action === "customer_acceptance_recorded" && event.opensolar_project_id === item.opensolar_project_id && event.proposal_version === item.proposal_version)) {
        handoverPackageForm.elements.namedItem("proposal_package").add(new Option(item.opensolar_project_id + " · " + item.proposal_version, key));
      }
    }
    for (const item of (Array.isArray(data.handover_packages) ? data.handover_packages : [])) {
      projectMilestoneList.append(node("li", "Supplementary package prepared for owner review · " + item.proposal_version + " · " + item.file_count + " selected files · " + item.recorded_at.slice(0, 10) + " · no external transfer recorded"));
    }
    updateProjectExceptionResolution();
    renderHandoverPackageDocuments();
  } catch (error) {
    if (!stillCurrent()) return;
    showRequestError(projectMilestoneStatus, error, ownerAccessMessage(error, "Could not load project history."));
    projectMilestoneStatus.className = "crm-status error";
  }
}
projectMilestoneForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!selectedEnquiry) return;
  const requestedEnquiry = selectedEnquiry;
  const values = Object.fromEntries(new FormData(projectMilestoneForm));
  try {
    const pkg = JSON.parse(String(values.proposal_package || ""));
    if (!pkg.opensolar_project_id || !pkg.proposal_version) throw new Error("Choose the exact OpenSolar proposal version.");
    values.opensolar_project_id = pkg.opensolar_project_id;
    values.proposal_version = pkg.proposal_version;
  } catch (error) {
    showRequestError(projectMilestoneStatus, error, ownerAccessMessage(error, "Choose the exact OpenSolar proposal version."));
    projectMilestoneStatus.className = "crm-status error";
    return;
  }
  delete values.proposal_package;
  values.owner_confirmed = projectMilestoneForm.elements.namedItem("owner_confirmed").checked;
  values.submission_id = crypto.randomUUID();
  projectMilestoneStatus.textContent = "Saving the owner-verified milestone…";
  projectMilestoneStatus.className = "crm-status";
  try {
    await requestJson("/api/crm/project-milestones", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ enquiry_id: requestedEnquiry, ...values }),
    });
    if (selectedEnquiry !== requestedEnquiry) return;
    projectMilestoneForm.reset();
    projectOutcomeField.hidden = true;
    projectPaymentStatusField.hidden = true;
    commissionEligibilityField.hidden = true;
    commissionStatusField.hidden = true;
    commissionAmountField.hidden = true;
    exceptionResolutionField.hidden = true;
    projectMilestoneForm.elements.namedItem("resolves_event_id").required = false;
    for (const field of longTermCareFields) {
      field.hidden = true;
      const input = field.querySelector("select");
      if (input) input.required = false;
    }
    reviewDestinationField.hidden = true;
    projectMilestoneForm.elements.namedItem("review_destination_url").required = false;
    for (const field of acceptanceFields) {
      field.hidden = true;
      const control = field.querySelector("input,select");
      if (control) control.required = false;
    }
    driveFolderField.hidden = true;
    driveFilingGuidance.hidden = true;
    projectMilestoneForm.elements.namedItem("drive_folder_url").required = false;
    projectMilestoneForm.elements.namedItem("event_date").required = false;
    projectMilestoneForm.elements.namedItem("payment_request_status").required = false;
    projectMilestoneForm.elements.namedItem("commission_eligibility").required = false;
    projectMilestoneForm.elements.namedItem("commission_status").required = false;
    projectMilestoneForm.elements.namedItem("commission_amount_aud").required = false;
    projectDateLabel.textContent = "Relevant date";
    projectMilestoneForm.elements.namedItem("outcome").required = false;
    projectMilestoneForm.elements.namedItem("payment_request_status").required = false;
    projectMilestoneStatus.textContent = "Milestone recorded in the internal customer timeline. No customer message or payment was sent or collected.";
    await loadProjectMilestones();
    if (typeof refreshState === "function") await refreshState();
  } catch (error) {
    if (selectedEnquiry !== requestedEnquiry) return;
    showRequestError(projectMilestoneStatus, error, ownerAccessMessage(error, "Project milestone could not be saved."));
    projectMilestoneStatus.className = "crm-status error";
  }
});
handoverPackageForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!selectedEnquiry) return;
  const requestedEnquiry = selectedEnquiry;
  let pkg; try { pkg = JSON.parse(String(handoverPackageForm.elements.namedItem("proposal_package").value || "")); }
  catch { handoverPackageStatus.textContent = "Choose the exact accepted proposal version."; handoverPackageStatus.className = "crm-status error"; return; }
  const documentIds = [...handoverPackageForm.querySelectorAll('input[name="document_ids"]:checked')].map(input => input.value);
  if (!documentIds.length || documentIds.length > 8) { handoverPackageStatus.textContent = "Select between one and eight files."; handoverPackageStatus.className = "crm-status error"; return; }
  handoverPackageStatus.textContent = "Preparing a private download for owner review…"; handoverPackageStatus.className = "crm-status";
  try {
    const response = await fetch("/api/crm/installer-handover-pack", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ enquiry_id: requestedEnquiry, opensolar_project_id: pkg.opensolar_project_id, proposal_version: pkg.proposal_version, document_ids: documentIds }) });
    if (selectedEnquiry !== requestedEnquiry) return;
    if (!response.ok) { let message = "The handover package could not be prepared."; try { message = (await response.json()).error || message; } catch {} throw new Error(message); }
    const blob = await response.blob();
    if (selectedEnquiry !== requestedEnquiry) return;
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = "energy-with-mark-handover-" + requestedEnquiry + ".zip"; link.click(); URL.revokeObjectURL(url);
    handoverPackageStatus.textContent = "Private download prepared for owner review. No files were sent or uploaded; file the approved items manually."; handoverPackageStatus.className = "crm-status";
    await loadProjectMilestones();
  } catch (error) { if (selectedEnquiry === requestedEnquiry) showRequestError(handoverPackageStatus, error, ownerAccessMessage(error, "The handover package could not be prepared.")); }
});
loadCandidates();


