export const proposalDirectionOptions = Object.freeze({
  formal_proposal: "Customer explicitly asked for a formal proposal",
  conditional_design: "Customer asked for an indicative, conditional design",
  wait: "Customer wants to wait",
  different_solution: "Customer asked to consider a different solution",
  declined: "Customer declined or chose no change",
});

export const proposalReadinessEvidenceKeys = Object.freeze({
  bill_pages: "Complete electricity bill pages",
  switchboard_meter_photos: "Safe front-view meter or switchboard evidence",
  ground_level_roof_photos: "Ground-level roof evidence",
  existing_inverter_details: "Existing inverter details",
  battery_location_view: "Possible battery location evidence",
  operating_profile_future_loads: "Operating profile and relevant future loads",
  multi_site_meter_mapping: "Multi-site meter and NMI mapping",
  installer_site_review: "Installer site review or technical confirmation",
});

export const reminderTimeZoneOptions = Object.freeze({
  "Australia/Perth": "Perth (Western Australia)",
  "Australia/Darwin": "Darwin (Northern Territory)",
  "Australia/Brisbane": "Brisbane (Queensland)",
  "Australia/Adelaide": "Adelaide (South Australia)",
  "Australia/Sydney": "Sydney and Canberra (NSW/ACT)",
  "Australia/Melbourne": "Melbourne (Victoria)",
  "Australia/Hobart": "Hobart (Tasmania)",
  "Australia/Lord_Howe": "Lord Howe Island",
});

const evidenceStatuses = new Set(["verified", "received_unverified", "still_needed", "installer_only", "not_required"]);
const validChannels = new Set(["call", "email"]);

export function proposalReadinessHostAllowed(hostname) {
  const host = typeof hostname === "string" ? hostname.toLowerCase().replace(/\.$/, "") : "";
  return host === "energywithmark.com.au"
    || host === "energy-with-mark-business.pages.dev"
    || /^[a-z0-9][a-z0-9-]*\.energy-with-mark-business\.pages\.dev$/.test(host);
}

export function extractAgreedCustomerReminder(detailsJson) {
  if (typeof detailsJson !== "string" || detailsJson.length > 4096) return null;
  let details;
  try { details = JSON.parse(detailsJson); } catch { return null; }
  if (!details || details.workflow !== "proposal_readiness_direction/v1" || details.reminder_agreed !== true) return null;
  const trigger = text(details.reminder_trigger, 240);
  if (!trigger || trigger.length < 5) return null;
  const direction = text(details.direction, 40);
  const recordedAt = text(details.recorded_at, 40);
  if (!direction || !recordedAt || Number.isNaN(Date.parse(recordedAt))) return null;
  let dueAt = null;
  let timeZone = null;
  if (details.reminder_due_at !== null && details.reminder_due_at !== undefined) {
    if (typeof details.reminder_due_at !== "string" || Number.isNaN(Date.parse(details.reminder_due_at)) || !Object.hasOwn(reminderTimeZoneOptions, details.reminder_time_zone)) return null;
    dueAt = new Date(details.reminder_due_at).toISOString();
    timeZone = details.reminder_time_zone;
  }
  return { direction, trigger, recorded_at: recordedAt, due_at: dueAt, time_zone: timeZone };
}

export function localDateTimeToUtc(localDateTime, timeZone) {
  if (typeof localDateTime !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localDateTime)) return null;
  if (typeof timeZone !== "string" || !Object.hasOwn(reminderTimeZoneOptions, timeZone)) return null;
  const [datePart, timePart] = localDateTime.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const normalized = new Date(targetAsUtc);
  if (normalized.getUTCFullYear() !== year || normalized.getUTCMonth() !== month - 1 || normalized.getUTCDate() !== day || normalized.getUTCHours() !== hour || normalized.getUTCMinutes() !== minute) return null;
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const wanted = `${datePart}T${timePart}`;
  const matches = [];
  for (let offsetMinutes = -720; offsetMinutes <= 720; offsetMinutes += 15) {
    const candidate = targetAsUtc + offsetMinutes * 60_000;
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map(part => [part.type, part.value]));
    if (`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}` === wanted) matches.push(candidate);
  }
  if (matches.length !== 1) return null;
  return new Date(matches[0]).toISOString();
}

const text = (value, max) => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean && clean.length <= max ? clean : null;
};

export function parseProposalDirection(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Enter a valid customer direction." };
  const direction = text(input.direction, 40);
  if (!direction || !Object.hasOwn(proposalDirectionOptions, direction)) return { ok: false, error: "Choose a listed customer direction." };
  const channel = text(input.channel, 16);
  if (!channel || !validChannels.has(channel)) return { ok: false, error: "Choose whether the direction came from a call or email." };
  const sourceReference = text(input.source_reference, 200);
  if (!sourceReference) return { ok: false, error: "Add the call date/time or linked email reference." };
  const customerWords = text(input.customer_words, 600);
  if (!customerWords || customerWords.length < 8) return { ok: false, error: "Record the customer's actual direction in their own words." };
  const ownerNote = text(input.owner_note, 600);
  if (!ownerNote || ownerNote.length < 8) return { ok: false, error: "Add an internal note explaining the decision and scope." };
  if (typeof input.reminder_agreed !== "boolean") return { ok: false, error: "Record whether the customer expressly agreed to a future reminder." };
  const rawReminderTrigger = input.reminder_trigger ?? "";
  const parsedReminderTrigger = text(rawReminderTrigger, 240);
  if (parsedReminderTrigger === null && rawReminderTrigger !== "") return { ok: false, error: "Shorten the agreed reminder trigger to 240 characters." };
  const reminderTrigger = parsedReminderTrigger ?? "";
  if (input.reminder_agreed && (!reminderTrigger || reminderTrigger.length < 5)) return { ok: false, error: "Record the customer's agreed reminder date or trigger." };
  if (!input.reminder_agreed && reminderTrigger) return { ok: false, error: "Do not record a reminder trigger unless the customer expressly agreed to it." };
  const rawReminderLocalAt = input.reminder_local_at ?? "";
  const reminderLocalAt = text(rawReminderLocalAt, 16);
  if (reminderLocalAt === null && rawReminderLocalAt !== "") return { ok: false, error: "Choose a valid customer-local reminder date and time." };
  let reminderDueAt = null;
  let reminderTimeZone = null;
  if (reminderLocalAt) {
    if (!input.reminder_agreed) return { ok: false, error: "A reminder date requires the customer's explicit agreement." };
    if (typeof input.reminder_time_zone !== "string" || !Object.hasOwn(reminderTimeZoneOptions, input.reminder_time_zone)) return { ok: false, error: "Choose the customer's Australian time zone." };
    reminderDueAt = localDateTimeToUtc(reminderLocalAt, input.reminder_time_zone);
    if (!reminderDueAt) return { ok: false, error: "That local time is invalid or ambiguous because of daylight saving. Choose another time." };
    reminderTimeZone = input.reminder_time_zone;
  }
  return { ok: true, value: { direction, direction_label: proposalDirectionOptions[direction], channel, source_reference: sourceReference, customer_words: customerWords, owner_note: ownerNote, reminder_agreed: input.reminder_agreed, reminder_trigger: input.reminder_agreed ? reminderTrigger : null, reminder_due_at: reminderDueAt, reminder_time_zone: reminderTimeZone } };
}

export function evaluateProposalReadiness({
  enquiryOpen = true,
  propertyCount = 0,
  currentAssessment = null,
  directionRecord = null,
  evidence = [],
  billDocumentIds = [],
  emailSourceLinked = false,
} = {}) {
  const finish = (status, reasons = []) => ({ status, reasons });
  if (directionRecord?.direction === "declined" || !enquiryOpen) return finish("customer_not_proceeding");
  if (directionRecord?.direction === "wait") return finish("customer_waiting");
  if (directionRecord?.direction === "different_solution") return finish("alternative_assessment_needed");
  if (!currentAssessment?.request_id || !/^[a-f0-9]{64}$/i.test(String(currentAssessment.report_sha256 ?? "")) || !currentAssessment.sent_at) {
    return finish("needs_photos_or_evidence", ["current_assessment_not_sent_confirmed"]);
  }
  if (propertyCount < 1) return finish("needs_photos_or_evidence", ["property_not_linked_to_opportunity"]);
  if (!directionRecord) return finish("needs_customer_direction", ["customer_direction_not_recorded"]);
  if (directionRecord.assessment_request_id !== currentAssessment.request_id || directionRecord.assessment_report_sha256 !== currentAssessment.report_sha256) {
    return finish("needs_customer_direction", ["assessment_changed_after_direction_recorded"]);
  }
  if (directionRecord.channel === "email" && !emailSourceLinked) return finish("needs_customer_direction", ["email_source_not_linked_to_customer"]);

  const byKey = new Map(evidence.map(item => [item?.evidence_key, item]));
  const bill = byKey.get("bill_pages");
  if (!bill || bill.status !== "verified" || !billDocumentIds.includes(bill.source_reference)) {
    return finish("needs_photos_or_evidence", ["verified_bill_source_missing"]);
  }
  const missing = Object.keys(proposalReadinessEvidenceKeys).filter(key => !byKey.has(key));
  if (missing.length) return finish("needs_photos_or_evidence", missing.map(key => `evidence_status_missing:${key}`));

  const unresolved = [...byKey.values()].filter(item => ["still_needed", "received_unverified"].includes(item.status));
  const installerOnly = [...byKey.values()].filter(item => item.status === "installer_only");
  if (directionRecord.direction === "conditional_design") return finish("preliminary_conditional_design_possible", [
    ...unresolved.map(item => `conditional_unknown:${item.evidence_key}`),
    ...installerOnly.map(item => `installer_check:${item.evidence_key}`),
  ]);
  if (unresolved.length) return finish("needs_photos_or_evidence", unresolved.map(item => `evidence_unverified_or_needed:${item.evidence_key}`));
  if (installerOnly.length) return finish("needs_installer_technical_review", installerOnly.map(item => `installer_check:${item.evidence_key}`));
  if (directionRecord.direction !== "formal_proposal") return finish("needs_customer_direction", ["formal_proposal_authority_not_recorded"]);
  return finish("ready_for_proposal");
}

/**
 * Minimum independent customer-identity and contact gate used by every
 * proposal lifecycle stage. Unknown or missing flags fail closed.
 */
export function proposalCustomerContactPermitted({contactConsent,doNotContact,identityReviewRequired}={}) {
  return contactConsent===1 && doNotContact===0 && identityReviewRequired===0;
}

/**
 * An OpenSolar case pack contains customer details and is an internal
 * preparation aid, NOT a licence to design, quote or contact.
 * Check this at the server boundary as well as in the CRM UI.
 */
export function openSolarCasePackPermission({
  readinessStatus, currentAssessment, contactConsent, doNotContact, identityReviewRequired,
} = {}) {
  if (identityReviewRequired !== 0) return {
    allowed: false, reason: "identity_review_required",
    message: "Resolve the customer identity review before preparing an OpenSolar case pack.",
  };
  if (!proposalCustomerContactPermitted({contactConsent,doNotContact,identityReviewRequired})) return {
    allowed: false, reason: "customer_contact_restricted",
    message: "Current customer contact restrictions do not permit preparing this OpenSolar case pack.",
  };
  if (!["ready_for_proposal", "preliminary_conditional_design_possible"].includes(readinessStatus)
    || !currentAssessment?.request_id
    || !/^[a-f0-9]{64}$/i.test(String(currentAssessment.report_sha256 ?? ""))
    || !Number.isFinite(Date.parse(currentAssessment.sent_at ?? ""))) {
    return {
      allowed: false, reason: "proposal_readiness_not_met",
      message: "A current sent-confirmed assessment, recorded customer direction, property and source-backed proposal evidence are required before preparing an OpenSolar case pack.",
    };
  }
  return { allowed: true, reason: "source_checked", message: null };
}
