const statusNode = document.querySelector("#connection-status");
const noticeNode = document.querySelector("#connection-notice");
const syncNode = document.querySelector("#sync-status");
const connectLink = document.querySelector("#connect-lark");
const syncButton = document.querySelector("#sync-inbox");
const folderSelect = document.querySelector("#mail-folder");
const inboxNode = document.querySelector("#inbox-items");
const draftForm = document.querySelector("#draft-form");
const draftButton = document.querySelector("#save-draft");
const draftStatus = document.querySelector("#draft-status");
const sendButton = document.querySelector("#send-email");
const sendStatus = document.querySelector("#send-status");
const newEmailButton = document.querySelector("#new-email-mode");
const assessmentTemplateButton = document.querySelector("#assessment-cover-template");
const assessmentTemplateNote = document.querySelector("#assessment-template-note");
const assessmentFollowupButton = document.querySelector("#assessment-followup-template");
const assessmentFollowupNote = document.querySelector("#assessment-followup-note");
const assessmentPdfInput = document.querySelector("#assessment-pdf");
const assessmentApprovedInput = document.querySelector("#assessment-approved");
let replySourceMessageId = null;

const params = new URLSearchParams(location.search);

async function readJsonResponse(response) {
  const contentType = response.headers.get("content-type") || "unknown content type";
  const raw = await response.text();
  try {
    return JSON.parse(raw);
  } catch {
    const finalPath = (() => { try { return new URL(response.url).pathname; } catch { return ""; } })();
    const redirectNote = response.redirected ? ` after redirect to ${finalPath}` : "";
    throw new Error(`The CRM API returned HTTP ${response.status} (${contentType}) instead of JSON${redirectNote}. The requested action was not confirmed; check the Production API route and access logs.`);
  }
}
const notices = {
  connected: "Lark Mail is connected. The owner-authorized mailbox folder check succeeded.",
  not_configured: "The app secret must be added to the Cloudflare Worker secret settings before connecting.",
  authorization_denied: "Lark authorization was cancelled. No mailbox token was saved.",
  connection_failed: "The mailbox connection could not be verified. Check the app configuration and try again.",
  mailbox_identity_mismatch: "The connected Lark account is not mark@energywithmark.com.au. No token was saved. Connect using the approved Energy With Mark mailbox.",
  lark_mailbox_profile_unavailable: "Lark could not verify the mailbox identity. No token was saved; try reconnecting later.",
};
noticeNode.textContent = notices[params.get("connection")] || "";

function makeMessage(item, enquiryOptions = []) {
  const article = document.createElement("article");
  article.className = "inbox-message";
  article.dataset.messageId = String(item.message_id || "");
  article.tabIndex = -1;
  const title = document.createElement("h3");
  title.textContent = item.subject || "(no subject)";
  const meta = document.createElement("p");
  meta.className = "crm-meta";
  let recipients = [];
  try { recipients = JSON.parse(item.to_json || "[]"); } catch { /* malformed provider metadata is shown without recipient details */ }
  const who = folderSelect.value === "SENT"
    ? `To: ${recipients.map(person => person.mail_address).filter(Boolean).join(", ") || "Recipient unavailable"}`
    : [item.from_name, item.from_email].filter(Boolean).join(" <") + (item.from_name && item.from_email ? ">" : "");
  const when = item.received_at ? new Date(item.received_at).toLocaleString("en-AU") : "Date unavailable";
  const link = item.enquiry_id ? `Matched to enquiry ${item.enquiry_id}` : item.person_id ? "Matched to an existing CRM contact only — no unique enquiry match; review before linking" : "No CRM contact match — review before linking";
  meta.textContent = `${who || "Unknown sender"} · ${when} · ${link}`;
  const body = document.createElement("pre");
  body.className = "inbox-body";
  body.textContent = item.body_text || "(No plain text body available.)";
  const attachment = document.createElement("p");
  attachment.className = "micro";
  let attachments = [];
  try { attachments = JSON.parse(item.attachments_json || "[]"); } catch { /* malformed provider metadata is shown as no attachment list */ }
  if (!attachments.length) {
    attachment.textContent = "No attachment listed.";
  } else {
    attachment.textContent = `${attachments.length} attachment${attachments.length === 1 ? "" : "s"} listed. They stay in Lark until you explicitly add one to case evidence; importing requires recorded customer bill-storage consent.`;
  }
  article.append(title, meta, body, attachment);
  if (item.enquiry_id && attachments.length) {
    const attachmentList = document.createElement("ul");
    attachmentList.className = "mail-attachment-list";
    for (const file of attachments) {
      const entry = document.createElement("li");
      if (file.id && !file.is_inline && file.attachment_type !== 2) {
        const link = document.createElement("a");
        const query = new URLSearchParams({ message_id: item.message_id, attachment_id: file.id });
        link.href = `/api/crm/communications/attachment?${query.toString()}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `Download ${file.filename || "attachment"} from Lark`;
        entry.append(link);
        if (folderSelect.value === "INBOX") {
          const importButton = document.createElement("button");
          importButton.className = "button import-mail-evidence";
          importButton.type = "button";
          importButton.textContent = "Add to case evidence";
          importButton.addEventListener("click", async () => {
            importButton.disabled = true;
            importButton.textContent = "Checking consent and saving…";
            try {
              const response = await fetch("/api/crm/communications/attachment", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ message_id: item.message_id, attachment_id: file.id }),
              });
              const result = await readJsonResponse(response);
              if (!response.ok) throw new Error(result.error || "The attachment could not be added.");
              importButton.textContent = result.duplicate ? "Already in case evidence" : "Added to case evidence";
            } catch (error) {
              importButton.disabled = false;
              importButton.textContent = "Add to case evidence";
              const note = document.createElement("span");
              note.className = "crm-file-safety";
              note.textContent = error instanceof Error ? error.message : "The attachment could not be added.";
              entry.append(note);
            }
          });
          entry.append(importButton);
        }
      } else {
        entry.textContent = `${file.filename || "Attachment"} — download from Lark Mail to review.`;
      }
      attachmentList.append(entry);
    }
    article.append(attachmentList);
  }
  if (folderSelect.value === "INBOX" && item.enquiry_id && item.from_email) {
    const replyButton = document.createElement("button");
    replyButton.className = "button reply-message";
    replyButton.type = "button";
    replyButton.textContent = "Reply in this email thread";
    replyButton.addEventListener("click", () => {
      replySourceMessageId = item.message_id;
      draftButton.disabled = true;
      newEmailButton.hidden = false;
      draftForm.elements.to.value = item.from_email;
      draftForm.elements.purpose.value = "service_response";
      draftForm.elements.subject.value = /^(re|aw|sv)\s*:/i.test(item.subject || "") ? item.subject : `Re: ${item.subject || "your enquiry"}`;
      draftForm.elements.body.value = "";
      draftStatus.textContent = `Replying to the matched Inbox message: ${item.subject || "(no subject)"}. Save as a new draft is unavailable in reply mode; the send action preserves this email thread.`;
      sendStatus.textContent = "Review the full reply below before confirming the send.";
      draftForm.elements.body.focus();
      draftForm.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    article.append(replyButton);
  }
  if (folderSelect.value === "INBOX" && !item.enquiry_id && item.from_email && enquiryOptions.length) {
    const review = document.createElement("div");
    review.className = "mail-link-review";
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Select the enquiry for ${item.from_email}`);
    const prompt = document.createElement("option");
    prompt.value = "";
    prompt.textContent = "Choose the matching enquiry after reviewing this message";
    select.append(prompt);
    for (const enquiry of enquiryOptions) {
      const option = document.createElement("option");
      option.value = enquiry.id;
      const property = [enquiry.property_name, enquiry.property_address, enquiry.property_suburb].filter(Boolean).join(", ");
      option.textContent = `${enquiry.reference} · ${enquiry.name}${property ? ` · ${property}` : ""}`;
      select.append(option);
    }
    const linkButton = document.createElement("button");
    linkButton.className = "button secondary-button";
    linkButton.type = "button";
    linkButton.disabled = true;
    linkButton.textContent = "Link reviewed message";
    select.addEventListener("change", () => { linkButton.disabled = !select.value; });
    linkButton.addEventListener("click", async () => {
      const enquiry = enquiryOptions.find(candidate => candidate.id === select.value);
      if (!enquiry) return;
      if (!window.confirm(`Link this Inbox message from ${item.from_email} to ${enquiry.reference} for customer history? The sender email must match exactly. This will not send a reply.`)) return;
      linkButton.disabled = true;
      syncNode.textContent = "Linking the reviewed Inbox message…";
      try {
        const response = await fetch("/api/crm/communications/link", {
          method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
          body: JSON.stringify({ message_id: item.message_id, enquiry_id: enquiry.id }),
        });
        const data = await readJsonResponse(response);
        if (!response.ok) throw new Error(data.error || "The Inbox message could not be linked.");
        syncNode.textContent = `Inbox message linked to ${enquiry.reference}. No reply was sent.`;
        await loadInbox();
      } catch (error) {
        linkButton.disabled = false;
        syncNode.textContent = error instanceof Error ? error.message : "The Inbox message could not be linked.";
      }
    });
    review.append(select, linkButton);
    article.append(review);
  }
  return article;
}

newEmailButton.addEventListener("click", () => {
  replySourceMessageId = null;
  draftForm.reset();
  draftButton.disabled = false;
  newEmailButton.hidden = true;
  draftStatus.textContent = "Compose a new email. Drafts remain unsent until you review them in Lark Mail.";
  sendStatus.textContent = "";
});

assessmentTemplateButton?.addEventListener("click", () => {
  if (replySourceMessageId) {
    assessmentTemplateNote.textContent = "Exit reply mode before inserting a new assessment cover template; the current reply has not been changed.";
    return;
  }
  draftForm.elements.purpose.value = "service_response";
  draftForm.elements.subject.value = "Your Energy Assessment from Energy With Mark";
  draftForm.elements.body.value = `Hi [first name],

Thank you for sharing information about [property or site]. Your Energy Assessment is ready for review. [Attach Mark's approved Energy Assessment PDF in Lark Mail before sending.]

The approved report estimates [copy the relevant savings, solar or battery options, and indicative installed costs exactly as shown in the report]. It explains the assumptions and limitations behind those figures.

Would you like to ask questions by replying to this email or request a phone discussion? You can also send relevant information, ask for changes, take time to consider, or decide not to proceed.

A formal Class A Energy Solutions proposal is optional. It would only be prepared if you request one after discussing and confirming the direction you want. Receiving this Energy Assessment or a later formal proposal does not create a purchase obligation. If you choose to accept or sign a formal proposal or agreement, its terms and applicable protections will govern.

Kind regards,
Mark
Energy With Mark`;
  assessmentTemplateNote.textContent = "Template inserted only. Replace every bracketed item using the exact owner-approved assessment and attach that PDF in Lark Mail. Nothing has been saved or sent.";
  draftStatus.textContent = "Assessment cover template ready for owner review. The message remains in this form until you save it as a draft.";
  sendStatus.textContent = "No message has been sent. Sending remains a separate action requiring review and confirmation.";
  draftForm.elements.body.focus();
});

assessmentFollowupButton?.addEventListener("click", () => {
  if (replySourceMessageId) {
    assessmentFollowupNote.textContent = "Exit reply mode before preparing a new follow-up draft; the current reply has not been changed.";
    return;
  }
  draftForm.elements.purpose.value = "service_response";
  draftForm.elements.subject.value = "A quick check-in about your Energy Assessment";
  draftForm.elements.body.value = `Hi [first name],

I wanted to check whether you have any questions about the Energy Assessment I sent on [date]. If it would help, I’m happy to clarify the options by email or arrange a phone discussion at a time that suits you.

There is no pressure to proceed. A formal Class A Energy Solutions proposal is optional and would only be prepared if you ask for one after discussing the direction you want. Receiving an assessment or proposal does not create a purchase obligation.

If now is not a good time, or you would prefer no further follow-up, just let me know.

Kind regards,
Mark
Energy With Mark`;
  assessmentFollowupNote.textContent = "Draft text inserted for review only. Check recent Inbox and Sent activity, the agreed next step and current contact preference; personalise the date and name. Nothing has been saved or sent.";
  draftStatus.textContent = "Assessment follow-up wording is ready for owner review. Confirm the customer's current status before saving or sending.";
  sendStatus.textContent = "No message has been sent. Sending remains a separate action requiring review and confirmation.";
  draftForm.elements.body.focus();
});

async function loadInbox() {
  const folder = folderSelect.value;
  const folderLabel = folder === "SENT" ? "Sent" : "Inbox";
  const response = await fetch(`/api/crm/communications/messages?folder=${encodeURIComponent(folder)}`, { credentials: "same-origin", cache: "no-store" });
  const data = await readJsonResponse(response);
  if (!response.ok) throw new Error(data.error || "The inbox list is unavailable.");
  let enquiries = [];
  if (folder === "INBOX") {
    try {
      const crmResponse = await fetch("/api/crm/enquiries", { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" });
      const crmData = await crmResponse.json();
      if (crmResponse.ok && Array.isArray(crmData.items)) enquiries = crmData.items;
    } catch { /* Inbox review remains available if the CRM enquiry list cannot be read */ }
  }
  inboxNode.replaceChildren(...(data.items || []).map(item => {
    const sender = String(item.from_email || "").trim().toLowerCase();
    const matches = folder === "INBOX" && !item.enquiry_id
      ? enquiries.filter(enquiry => String(enquiry.email || "").trim().toLowerCase() === sender)
      : [];
    return makeMessage(item, matches);
  }));
  if (!(data.items || []).length) {
    if (folder === "SENT") {
      const lastCheck = data.last_synced_at
        ? ` Latest mailbox check completed ${new Date(data.last_synced_at).toLocaleString("en-AU")}.`
        : "";
      inboxNode.textContent = `No customer-linked Sent messages are saved in CRM.${lastCheck} Sent messages without an existing CRM customer match remain in Lark; syncing does not create contacts.`;
    } else {
      inboxNode.textContent = data.last_synced_at
        ? `The latest mailbox sync completed ${new Date(data.last_synced_at).toLocaleString("en-AU")}; no messages were present in the ${folderLabel} window.`
        : `No ${folderLabel.toLowerCase()} messages have been synced yet.`;
    }
  }
  document.dispatchEvent(new CustomEvent("ewm:mail-inbox-rendered",{detail:{folder}}));
}

folderSelect.addEventListener("change", () => {
  syncButton.textContent = `Sync latest 20 ${folderSelect.value === "SENT" ? "Sent" : "Inbox"} messages`;
  loadInbox().catch(error => { inboxNode.textContent = error instanceof Error ? error.message : "Mail list is unavailable."; });
});

syncButton.addEventListener("click", async () => {
  syncButton.disabled = true;
  const folder = folderSelect.value;
  const folderLabel = folder === "SENT" ? "Sent" : "Inbox";
  syncNode.textContent = `Reading the latest 20 messages in ${folderLabel}…`;
  try {
    const response = await fetch("/api/crm/communications/sync", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ folder }) });
    const data = await readJsonResponse(response);
    if (!response.ok) {
      if (data.code === "reauthorization_required" || data.code === "refresh_expired" || /^refresh_http_\\d{3}_20064$/.test(String(data.code || ""))) {
        throw new Error("Lark Mail needs to be reconnected before Inbox or Sent can sync. Saved CRM messages were left unchanged.");
      }
      throw new Error(data.error || "Inbox sync failed.");
    }
    const listedCount = Number(data.listed_count) || 0;
    const savedCount = Number(data.synced_count) || 0;
    const matchedCount = Number(data.matched_sender_count) || 0;
    syncNode.textContent = folder === "SENT"
      ? `Lark Sent check: ${listedCount} messages listed by Lark; ${savedCount} customer-linked messages saved to CRM. ${matchedCount} matched an existing CRM record. No contacts were created; unmatched messages remain in Lark.`
      : `Lark Inbox check: ${listedCount} messages listed by Lark; ${savedCount} messages saved to CRM. ${matchedCount} matched an existing CRM record. No contacts were created.`;
    await loadInbox();
  } catch (error) {
    syncNode.textContent = error instanceof Error ? error.message : "Inbox sync failed.";
  } finally {
    syncButton.disabled = false;
  }
});

draftForm.addEventListener("submit", async event => {
  event.preventDefault();
  draftButton.disabled = true;
  draftStatus.textContent = "Saving the draft to Lark Mail…";
  try {
    const form = new FormData(draftForm);
    const response = await fetch("/api/crm/communications/draft", {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: form.get("to"), purpose: form.get("purpose"), subject: form.get("subject"), body: form.get("body") }),
    });
    const data = await readJsonResponse(response);
    if (!response.ok) throw new Error(data.error || "The draft could not be saved.");
    draftStatus.textContent = `Draft saved in Lark Mail for the CRM enquiry (${data.purpose}). Draft ID: ${data.draft_id}. It was not sent.`;
    draftForm.reset();
  } catch (error) {
    draftStatus.textContent = error instanceof Error ? error.message : "The draft could not be saved.";
  } finally {
    draftButton.disabled = false;
  }
});

async function getSendRequestId(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const key = `ewm-send-approval:${Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("")}`;
  let requestId = sessionStorage.getItem(key);
  if (!requestId) {
    requestId = crypto.randomUUID();
    sessionStorage.setItem(key, requestId);
  }
  return requestId;
}

sendButton.addEventListener("click", async () => {
  if (!draftForm.reportValidity()) return;
  const form = new FormData(draftForm);
  const selectedPdf = assessmentPdfInput.files?.[0] || null;
  if (selectedPdf && (!selectedPdf.name.toLowerCase().endsWith(".pdf") || (selectedPdf.type && selectedPdf.type !== "application/pdf") || selectedPdf.size > 1_800_000)) {
    sendStatus.textContent = "Choose a PDF no larger than 1.8 MB.";
    return;
  }
  if (selectedPdf && !assessmentApprovedInput.checked) {
    sendStatus.textContent = "Confirm that this is the exact Mark-approved assessment report before sending.";
    return;
  }
  if (selectedPdf && replySourceMessageId) {
    sendStatus.textContent = "Exit reply mode before scheduling an assessment email; the assessment delivery route is a new owner-approved message.";
    return;
  }
  const toBase64 = async file => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return btoa(binary);
  };
  const payload = {
    to: String(form.get("to") || "").trim(),
    purpose: String(form.get("purpose") || ""),
    subject: String(form.get("subject") || "").trim(),
    body: String(form.get("body") || "").trim(),
    confirmed: true,
    ...(selectedPdf ? { assessment_approved: true, attachment: { filename: selectedPdf.name, mime_type: "application/pdf", content_base64: await toBase64(selectedPdf) } } : {}),
  };
  const confirmation = [
    `Send this message with the approved Energy With Mark signature from ${"mark@energywithmark.com.au"} to ${payload.to}?`,
    `Purpose: ${payload.purpose === "marketing" ? "marketing (separate opt-in required)" : "response to this enquiry"}.`,
    `Subject: ${payload.subject}`,
    ...(selectedPdf ? [`Approved assessment report: ${selectedPdf.name} (${(selectedPdf.size / 1024).toFixed(0)} KB)`, "The PDF and your reviewed message plus the approved signature will be scheduled together after a natural delay. The Worker rechecks contact permission and new replies before sending; CRM records delivery only after Sent sync confirms the message and attachment."] : []),
    ...(replySourceMessageId ? [`This is a reply to the selected Inbox message and will retain its email thread headers.`] : []),
    selectedPdf ? "Your written message and assessment are shown above; the approved signature is added by the system. One approval schedules delivery after the Worker checks for new replies and changed permission." : "Your message is visible in the form; the approved signature will be added automatically. This action sends the signed message now.",
  ].join("\n\n");
  if (!window.confirm(confirmation)) return;
  sendButton.disabled = true;
  sendStatus.textContent = "Submitting the approved message to Lark Mail…";
  try {
    const approvedPayload = replySourceMessageId ? { ...payload, message_id: replySourceMessageId } : payload;
    const requestId = await getSendRequestId(approvedPayload);
    const response = await fetch(replySourceMessageId ? "/api/crm/communications/reply" : "/api/crm/communications/send", {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...approvedPayload, request_id: requestId }),
    });
    const data = await readJsonResponse(response);
    if (!response.ok) {
      const noRetry = response.status === 502 || /already (?:in progress|recorded)|do not retry/i.test(data.error || "");
      if (!noRetry) sendButton.disabled = false;
      sendStatus.textContent = data.error || "The message was not sent.";
      return;
    }
    sendStatus.textContent = data.already_queued
      ? `This exact assessment email is queued and is eligible after ${new Date(data.not_before).toLocaleString("en-AU")} during Melbourne business hours. No duplicate was created.`
      : data.queued
        ? `The exact approved assessment email is queued and is eligible after ${new Date(data.not_before).toLocaleString("en-AU")} during Melbourne business hours. It will run on a scheduled check after that, with contact permission and new Inbox replies rechecked.`
        : data.already_sent
          ? "This exact message was already recorded as sent. No second send was attempted."
          : data.assessment_attached
            ? `Lark accepted the approved report ${data.report_filename} to ${data.recipient}. It is awaiting the matching Sent sync before the CRM records Assessment sent.`
            : `${replySourceMessageId ? "Lark accepted the reply" : "Lark accepted the email"} to ${data.recipient}. Provider delivery confirmation has not been checked; use the Sent folder sync to confirm its appearance.`;
    replySourceMessageId = null;
  } catch {
    sendStatus.textContent = "The result could not be confirmed. Check Lark Sent before taking any further action; do not retry automatically.";
  }
});

async function prepareAcknowledgementFromHash() {
  if (!location.hash.startsWith("#ack=")) return;
  // Owner acknowledgement links must reveal the original draft editor.
  // This disclosure change does not create or send any message.
  const originalTools=document.querySelector("#owner-mail-workspace");
  if(originalTools)originalTools.open=true;
  const enquiryId = decodeURIComponent(location.hash.slice(5));
  history.replaceState(null, "", location.pathname + location.search);
  if (!/^[0-9a-f-]{36}$/i.test(enquiryId)) return;
  draftStatus.textContent = "Checking this enquiry’s email permission…";
  try {
    const response = await fetch("/api/crm/enquiries", { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" });
    const data = await readJsonResponse(response);
    if (!response.ok) throw new Error(data.error || "The owner CRM could not be checked.");
    const item = (data.items || []).find(candidate => candidate.id === enquiryId);
    if (!item) throw new Error("This enquiry was not found in the owner CRM.");
    if (!item.email || item.contact_preference !== "email" || Number(item.do_not_contact) === 1 || Number(item.identity_review_required) === 1 || ["closed", "closed_not_proceeding"].includes(String(item.status || "").toLowerCase())) {
      throw new Error("This enquiry is not eligible for an acknowledgement email draft. Check its contact preference and owner review flags.");
    }
    newEmailButton.hidden = false;
    draftForm.elements.to.value = item.email;
    draftForm.elements.purpose.value = "service_response";
    draftForm.elements.subject.value = `We’ve received your enquiry (${item.reference})`;
    const firstName = String(item.name || "").trim().split(/\s+/)[0] || "there";
    const topic = item.interest ? ` about ${item.interest}` : "";
    draftForm.elements.body.value = `Hi ${firstName},

Thanks for contacting Energy With Mark${topic}. We’ve received your enquiry and will review the information you shared. We’ll follow up by email.

Regards,
Mark
Energy With Mark`;
    draftStatus.textContent = "Acknowledgement prepared from this enquiry. Review and edit it before saving; it will remain an unsent draft in Lark Mail.";
    sendStatus.textContent = "This draft has not been sent. Sending remains a separate action with exact-message confirmation.";
  } catch (error) {
    draftStatus.textContent = error instanceof Error ? error.message : "The acknowledgement draft could not be prepared.";
  }
}


prepareAcknowledgementFromHash();

fetch("/api/crm/communications/status", { credentials: "same-origin", cache: "no-store" })
  .then(async response => {
    const data = await readJsonResponse(response);
    if (!response.ok) throw new Error(data.error || "Connection status is unavailable.");
    if (data.status === "connected") {
      statusNode.textContent = `Lark connection recorded for ${data.mailbox}. ${data.readiness_reason || "Live provider capability not independently checked."} This status alone does not prove a successful send.`;
      syncNode.textContent = data.last_synced_at ? `Last successful recorded mailbox sync ${new Date(data.last_synced_at).toLocaleString("en-AU")}.${data.sync_over_48_hours ? " Sync is older than 48 hours; check current Inbox and Sent." : ""}` : "No successful Inbox/Sent sync is recorded.";
      syncButton.disabled = !data.inbox_sync_enabled;
      syncButton.textContent = `Sync latest 20 ${folderSelect.value === "SENT" ? "Sent" : "Inbox"} messages`;
      draftButton.disabled = !data.draft_enabled;
      sendButton.disabled = !data.message_send_enabled;
      if (data.inbox_sync_enabled) await loadInbox();
    } else {
      statusNode.textContent = data.status === "reauthorization_required" ? `Reconnect Lark Mail for ${data.mailbox}.` : `Not connected to ${data.mailbox}.`;
      connectLink.hidden = !data.configured;
      syncButton.disabled = true;
      draftButton.disabled = true;
      sendButton.disabled = true;
    }
  })
  .catch(error => { statusNode.textContent = error instanceof Error ? error.message : "Connection status is unavailable."; syncButton.disabled = true; draftButton.disabled = true; sendButton.disabled = true; });

