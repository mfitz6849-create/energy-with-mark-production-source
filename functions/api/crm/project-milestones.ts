import { ownerJsonWriteGuard } from "./owner-json-write-guard.mjs";
import { requireOwner, type Env } from "../../_auth";
import { proposalReadinessHostAllowed } from "./proposal-readiness-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});
const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const actions = new Set([
  "customer_acceptance_recorded", "class_a_project_confirmed", "installer_handover_filed",
  "installation_date_recorded", "installation_outcome_confirmed", "final_payment_request_recorded",
  "final_customer_payment_reconciled", "commission_payment_reconciled", "aftercare_owner_review_task_recorded",
  "project_cancellation_recorded", "project_dispute_recorded", "project_variation_referred", "installer_issue_referred",
  "project_exception_resolved", "long_term_care_follow_up_recorded", "customer_review_request_ready_recorded",
  "customer_handover_share_authorized_recorded", "customer_handover_share_withdrawn_recorded",
  "installation_confirmed",
]);
const titles: Record<string, string> = {
  customer_acceptance_recorded: "Customer acceptance evidence recorded",
  class_a_project_confirmed: "Class A project confirmation recorded",
  installer_handover_filed: "Manual installer handover filing recorded",
  installation_date_recorded: "Expected installation date recorded",
  installation_outcome_confirmed: "Installation outcome recorded",
  final_payment_request_recorded: "Class A final payment request status recorded",
  final_customer_payment_reconciled: "Final payment evidence reconciled",
  commission_payment_reconciled: "Mark commission status recorded",
  aftercare_owner_review_task_recorded: "Aftercare owner review task recorded",
  project_cancellation_recorded: "Class A project cancellation recorded",
  project_dispute_recorded: "Project dispute referred to owner",
  project_variation_referred: "Post-acceptance variation referred to Class A",
  installer_issue_referred: "Installation issue referred to Class A",
  project_exception_resolved: "Project issue resolution evidence recorded",
  long_term_care_follow_up_recorded: "Long-term customer care follow-up authorized",
  customer_review_request_ready_recorded: "Owner confirmed post-install review invitation is ready",
  customer_handover_share_authorized_recorded: "Customer permission to share selected files with Class A recorded",
  customer_handover_share_withdrawn_recorded: "Customer permission to share selected files withdrawn",
  installation_confirmed: "Owner-confirmed installation entered aftercare",
};
type Row = { id: string; details_json: string | null; occurred_at: string };
type Package = { opensolar_project_id: string; proposal_version: string };
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean && clean.length <= max && !/[\r\n\u0000-\u001f]/.test(clean) ? clean : null;
}
function evidenceReference(value: unknown): string | null {
  const ref = text(value, 200);
  if (!ref) return null;
  const match = /^(OpenSolar|ClassA|Bank|Drive|Lark):([A-Za-z0-9_-]{4,180})$/.exec(ref);
  return match ? match[1] + ":" + match[2] : null;
}
function driveFolderUrl(value: unknown): string | null {
  const raw = text(value, 500);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "drive.google.com"
      || url.username || url.password || !/^\/drive\/folders\/[A-Za-z0-9_-]{10,200}$/.test(url.pathname)) return null;
    return url.origin + url.pathname;
  } catch { return null; }
}
function date(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const n = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === value ? value : null;
}
function packageMatches(d: Record<string, unknown> | null, pkg: Package) {
  return d?.opensolar_project_id === pkg.opensolar_project_id && d?.proposal_version === pkg.proposal_version;
}
function details(row: Row): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(row.details_json ?? "");
    return parsed && parsed.workflow === "project_milestone/v1" && actions.has(parsed.action) ? parsed : null;
  } catch { return null; }
}
function view(row: Row) {
  const d = details(row);
  if (!d) return null;
  return { id: row.id, action: d.action, title: titles[String(d.action)] ?? "Project milestone",
    opensolar_project_id: d.opensolar_project_id, proposal_version: d.proposal_version,
    event_date: d.event_date ?? null, outcome: d.outcome ?? null, payment_request_status: d.payment_request_status ?? null,
    commission_eligibility: d.commission_eligibility ?? null, commission_status: d.commission_status ?? null,
    commission_amount_aud: d.commission_amount_aud ?? null, resolves_event_id: d.resolves_event_id ?? null,
    care_horizon: d.care_horizon ?? null, care_reason: d.care_reason ?? null,
    accepted_option: d.accepted_option ?? null, acceptance_method: d.acceptance_method ?? null,
    drive_folder_url: driveFolderUrl(d.drive_folder_url),
    review_destination_url: d.review_destination_url ?? null,
    share_authorized: typeof d.share_authorized === "boolean" ? d.share_authorized : null,
    evidence_reference: d.evidence_reference, recorded_at: row.occurred_at };
}
async function getOwner(request: Request, env: Env) {
  if (!proposalReadinessHostAllowed(new URL(request.url).hostname)) return null;
  return requireOwner(request, env);
}
async function load(env: Env, id: string) {
  const enquiry = await env.DB.prepare("SELECT id,opportunity_id,bill_storage_consent FROM enquiries WHERE id=? LIMIT 1")
    .bind(id).first<{ id: string; opportunity_id: string; bill_storage_consent: number }>();
  if (!enquiry) return null;
  const rows = await env.DB.prepare("SELECT id,details_json,occurred_at FROM activity_events WHERE enquiry_id=? AND event_type='project_milestone_recorded' ORDER BY occurred_at ASC,id ASC LIMIT 300")
    .bind(id).all<Row>();
  const documents = await env.DB.prepare("SELECT id,filename,mime_type,byte_size,sha256,created_at FROM bill_documents WHERE enquiry_id=? ORDER BY created_at DESC LIMIT 100")
    .bind(id).all<{ id: string; filename: string; mime_type: string; byte_size: number; sha256: string; created_at: string }>();
  const packages = await env.DB.prepare("SELECT id,details_json,occurred_at FROM activity_events WHERE enquiry_id=? AND event_type='installer_handover_package_prepared' ORDER BY occurred_at DESC,id DESC LIMIT 20")
    .bind(id).all<{ id: string; details_json: string | null; occurred_at: string }>();
  return { enquiry, documents: documents.results ?? [], packages: packages.results ?? [], events: (rows.results ?? []).map(view).filter(Boolean) as NonNullable<ReturnType<typeof view>>[] };
}
async function sentPackageExists(env: Env, id: string, pkg: Package) {
  const rows = await env.DB.prepare("SELECT details_json FROM activity_events WHERE enquiry_id=? AND event_type='proposal_lifecycle_recorded' ORDER BY occurred_at DESC,id DESC LIMIT 100")
    .bind(id).all<{ details_json: string | null }>();
  const legacy=(rows.results ?? []).some(row => {
    try {const d=JSON.parse(row.details_json??"");return d?.workflow==="proposal_lifecycle/v1"&&d?.action==="sent_confirmed"&&packageMatches(d,pkg);}
    catch{return false;}
  });
  if(legacy)return true;
  // New owner-approved Lark send has its own genuine provider receipt and exact attached PDF.
  // It is NOT represented as a legacy Sent-folder sync confirmation.
  const presentation=await env.DB.prepare("SELECT id FROM proposal_presentations WHERE enquiry_id=? AND internal_project_ref=? AND proposal_version=? AND send_status='accepted_by_lark' AND provider_message_id IS NOT NULL LIMIT 1")
   .bind(id,pkg.opensolar_project_id,pkg.proposal_version).first();
  return Boolean(presentation);
}
async function milestoneId(enquiryId: string, pkg: Package, action: string, discriminator: string) {
  const source = [enquiryId, pkg.opensolar_project_id, pkg.proposal_version, action, discriminator].join("\u001f");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  return "project-milestone:" + [...new Uint8Array(digest)].slice(0, 20).map(b => b.toString(16).padStart(2, "0")).join("");
}

function nextMelbourneBusinessMorning(dateOnly: string) {
  const [year, month, day] = dateOnly.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day));
  target.setUTCDate(target.getUTCDate() + 1);
  while (target.getUTCDay() === 0 || target.getUTCDay() === 6) target.setUTCDate(target.getUTCDate() + 1);
  const localTargetAsUtc = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate(), 9, 0);
  let guess = localTargetAsUtc;
  for (let i = 0; i < 2; i += 1) {
    const rendered = new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const localAsUtc = Date.UTC(
      Number(rendered.find(part => part.type === "year")?.value),
      Number(rendered.find(part => part.type === "month")?.value) - 1,
      Number(rendered.find(part => part.type === "day")?.value),
      Number(rendered.find(part => part.type === "hour")?.value),
      Number(rendered.find(part => part.type === "minute")?.value),
    );
    guess += localTargetAsUtc - localAsUtc;
  }
  return new Date(guess).toISOString();
}
// Read the current Today action, but do not change it until the project
// milestone is committed in the same D1 transaction.
async function readProjectTodayTransition(env: Env, opportunityId: string, title: string, dueAt: string) {
  const current = await env.DB.prepare("SELECT next_action,next_action_at FROM opportunities WHERE id=? LIMIT 1")
    .bind(opportunityId).first<{ next_action: string; next_action_at: string | null }>();
  if (!current) return null;
  const action = current.next_action?.trim() ?? "";
  const mayReplace = action === "Review enquiry" || action.startsWith("Energy project:")
    || action.startsWith("Review proposal follow-up draft");
  if (!mayReplace && action !== title) return null;
  return { fromAction: current.next_action, fromAt: current.next_action_at, toAction: title, toAt: dueAt };
}
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    if (!await getOwner(request, env)) return json({ error: "Owner access required." }, 401);
    const id = new URL(request.url).searchParams.get("enquiry_id")?.trim() ?? "";
    if (!isId(id)) return json({ error: "Choose a valid enquiry." }, 400);
    const record = await load(env, id);
    const classARows=await env.DB.prepare("SELECT internal_project_ref,proposal_version,class_a_status FROM proposal_presentations WHERE enquiry_id=? AND accepted_at IS NOT NULL LIMIT 50").bind(id).all<{internal_project_ref:string;proposal_version:string;class_a_status:string}>();
    return record ? json({ ok: true, class_a_statuses:classARows.results??[], milestones: record.events, bill_storage_consent: record.enquiry.bill_storage_consent === 1, documents: record.documents, handover_packages: record.packages.map(row => { try { const d = JSON.parse(row.details_json ?? ""); return d?.workflow === "installer_handover_package/v1" ? { recorded_at: row.occurred_at, proposal_version: d.proposal_version, file_count: Array.isArray(d.document_ids) ? d.document_ids.length : 0, package_sha256: d.package_sha256 } : null; } catch { return null; } }).filter(Boolean) }) : json({ error: "Enquiry not found." }, 404);
  } catch (error) {
    console.error("Project milestone read failed", error instanceof Error ? error.message : "unknown_error");
    return json({ error: "Project history could not be loaded." }, 503);
  }
};
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const owner = await getOwner(request, env);
    if (!owner) return json({ error: "Owner access required." }, 401);
    const writeGuard = ownerJsonWriteGuard(request);
    if (!writeGuard.ok) return json({ error: writeGuard.error }, writeGuard.status);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return json({ error: "Project update is too large." }, 413);
    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "Enter a valid project update." }, 400);
      body = parsed as Record<string, unknown>;
    } catch { return json({ error: "Enter valid JSON." }, 400); }

    const id = typeof body.enquiry_id === "string" ? body.enquiry_id.trim() : "";
    const action = typeof body.action === "string" ? body.action : "";
    if (action === "installation_confirmed") return json({ error: "Installation confirmation is recorded only from a verified owner installation outcome." }, 400);
    const opensolarProjectId = text(body.opensolar_project_id, 80);
    const proposalVersion = text(body.proposal_version, 80);
    const pkg = { opensolar_project_id: opensolarProjectId ?? "", proposal_version: proposalVersion ?? "" };
    const reference = evidenceReference(body.evidence_reference);
    const acceptedOption = action === "customer_acceptance_recorded" ? text(body.accepted_option, 120) : null;
    const driveFolder = action === "installer_handover_filed" ? driveFolderUrl(body.drive_folder_url) : null;
    const acceptanceMethod = action === "customer_acceptance_recorded" ? text(body.acceptance_method, 32) : null;
    const resolvesEventId = action === "project_exception_resolved" ? text(body.resolves_event_id, 100) : null;
    const careHorizon = action === "long_term_care_follow_up_recorded" ? text(body.care_horizon, 16) : null;
    const careReason = action === "long_term_care_follow_up_recorded" ? text(body.care_reason, 32) : null;
    const reviewDestinationRaw = action === "customer_review_request_ready_recorded" ? text(body.review_destination_url, 500) : null;
    let reviewDestinationUrl: string | null = null;
    if (reviewDestinationRaw) {
      try {
        const parsed = new URL(reviewDestinationRaw);
        if (parsed.protocol === "https:" && !parsed.username && !parsed.password && parsed.hostname.includes(".")
          && !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname.toLowerCase())) reviewDestinationUrl = parsed.toString();
      } catch { /* Invalid review destination is rejected below. */ }
    }
    if (!isId(id) || !actions.has(action) || !opensolarProjectId || !proposalVersion
      || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(opensolarProjectId)
      || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(proposalVersion)) {
      return json({ error: "Choose the exact OpenSolar project, proposal version and milestone." }, 400);
    }
    if (!reference) return json({ error: "Enter a provider record ID such as OpenSolar:ID, ClassA:ID, Bank:ID, Drive:ID or Lark:ID; never paste customer content." }, 400);
    const sharePermissionAction = action === "customer_handover_share_authorized_recorded" || action === "customer_handover_share_withdrawn_recorded";
    if (body.owner_confirmed !== true) return json({ error: "Confirm that you checked this milestone and its source." }, 400);
    const outcome = action === "installation_outcome_confirmed" ? text(body.outcome, 32) : null;
    if (action === "installation_outcome_confirmed" && !["completed", "completed_with_issues", "rescheduled", "not_installed", "uncertain"].includes(outcome ?? "")) {
      return json({ error: "Choose the installation outcome shown by the source." }, 400);
    }
    const dateRequired = action === "customer_acceptance_recorded" || action === "installation_date_recorded"
      || action === "customer_review_request_ready_recorded"
      || (action === "installation_outcome_confirmed" && ["completed", "completed_with_issues", "rescheduled"].includes(outcome ?? ""));
    const eventDate = body.event_date ? date(body.event_date) : null;
    if ((dateRequired && !eventDate) || (body.event_date && !eventDate)) return json({ error: action === "customer_acceptance_recorded" ? "Enter the verified acceptance date."
      : action === "customer_review_request_ready_recorded" ? "Enter the date of the customer's satisfaction message."
      : "Enter a valid installation date." }, 400);
    if (sharePermissionAction && (!eventDate || !/^(Lark|Drive):/.test(reference))) return json({ error: "Record the date and provider ID of the customer's written sharing permission or its withdrawal." }, 400);
    if (action === "installer_handover_filed" && !driveFolder) {
      return json({ error: "Paste the Google Drive customer-folder URL after manually filing the supplementary project files." }, 400);
    }
    if (action === "customer_acceptance_recorded") {
      const methodAndEvidenceMatch = (acceptanceMethod === "opensolar_online" && reference?.startsWith("OpenSolar:"))
        || (acceptanceMethod === "offline_signed" && (reference?.startsWith("Drive:") || reference?.startsWith("Lark:")))
        || (acceptanceMethod === "class_a_confirmation" && (reference?.startsWith("ClassA:") || reference?.startsWith("Lark:")));
      if (!acceptedOption || !["opensolar_online", "offline_signed", "class_a_confirmation"].includes(acceptanceMethod ?? "") || !methodAndEvidenceMatch) {
        return json({ error: "Record the customer's exact selected option and use the source ID that matches the verified acceptance route." }, 400);
      }
    }
    if (!await sentPackageExists(env, id, pkg)) return json({ error: "This exact OpenSolar version has no verified Sent-folder delivery record." }, 409);
    const record = await load(env, id);
    if (!record) return json({ error: "Enquiry not found." }, 404);
    const prior = record.events.filter(event => event.opensolar_project_id === pkg.opensolar_project_id && event.proposal_version === pkg.proposal_version);
    const postContract=await env.DB.prepare("SELECT class_a_status FROM proposal_presentations WHERE enquiry_id=? AND internal_project_ref=? AND proposal_version=? AND accepted_at IS NOT NULL ORDER BY created_at DESC LIMIT 1")
     .bind(id,pkg.opensolar_project_id,pkg.proposal_version).first<{class_a_status:string}>();
    const noClassAIssueReported=postContract?.class_a_status==="no_issue_reported";
    const classAIssueReported=postContract?.class_a_status==="issue_reported";
    const has = (name: string) => prior.some(event => event.action === name);
    const shareEvents = prior.filter(event => ["customer_handover_share_authorized_recorded", "customer_handover_share_withdrawn_recorded"].includes(event.action));
    const shareAuthorized = shareEvents.at(-1)?.action === "customer_handover_share_authorized_recorded";
    const exceptionActions = new Set(["project_cancellation_recorded", "project_dispute_recorded", "project_variation_referred", "installer_issue_referred"]);
    const resolvedEventIds = new Set(prior.filter(event => event.action === "project_exception_resolved" && event.resolves_event_id)
      .map(event => String(event.resolves_event_id)));
    const openProjectExceptions = prior.filter(event => exceptionActions.has(String(event.action))
      && (event.action === "project_cancellation_recorded" || !resolvedEventIds.has(event.id)));
    const hasProjectException = openProjectExceptions.length > 0 || classAIssueReported;
    const exceptionToResolve = resolvesEventId ? prior.find(event => event.id === resolvesEventId) : null;
    if (action === "project_exception_resolved") {
      if (!exceptionToResolve || !exceptionActions.has(String(exceptionToResolve.action))) return json({ error: "Choose an open issue from this exact project version." }, 400);
      if (exceptionToResolve.action === "project_cancellation_recorded") return json({ error: "A cancelled project is terminal and cannot be reopened as an aftercare case." }, 409);
      if (resolvedEventIds.has(String(exceptionToResolve.id))) return json({ error: "That issue already has a resolution record." }, 409);
    }
    const latestOutcomeEvent = [...prior].reverse().find(event => event.action === "installation_outcome_confirmed");
    const latestOutcome = latestOutcomeEvent?.outcome;
    const resolvesFinalProjectException = action === "project_exception_resolved"
      && openProjectExceptions.length === 1 && openProjectExceptions[0].id === resolvesEventId;
    const latestPaymentRequestStatus = [...prior].reverse().find(event =>
      ["installation_outcome_confirmed", "final_payment_request_recorded"].includes(String(event.action))
      && Boolean(event.payment_request_status))?.payment_request_status;
    const paymentStatusRequired = action === "final_payment_request_recorded"
      || (action === "installation_outcome_confirmed" && ["completed", "completed_with_issues"].includes(outcome ?? ""));
    if (sharePermissionAction) {
      if (!has("class_a_project_confirmed")&&!noClassAIssueReported) return json({ error: "Record the post-contract Class A status and resolve any reported issue before file-sharing." }, 409);
      if (action === "customer_handover_share_authorized_recorded" && (hasProjectException || has("project_cancellation_recorded"))) return json({ error: "Resolve project issues before preparing a file-sharing permission record." }, 409);
      if (action === "customer_handover_share_withdrawn_recorded" && !shareAuthorized) return json({ error: "There is no active customer file-sharing permission to withdraw." }, 409);
    }
    if (action === "customer_review_request_ready_recorded") {
      if (!reviewDestinationUrl) return json({ error: "Enter the verified HTTPS public review destination." }, 400);
      if (!eventDate || !reference.startsWith("Lark:")) return json({ error: "Record the date and Lark message ID of the customer's positive satisfaction signal before preparing a review invitation." }, 409);
      const latestCompletedEventDate = latestOutcomeEvent && ["completed", "completed_with_issues"].includes(String(latestOutcomeEvent.outcome))
        ? latestOutcomeEvent.event_date : null;
      if (!has("installation_confirmed") || hasProjectException) return json({ error: "Confirm a completed installation and resolve open project issues before preparing a review invitation." }, 409);
      if (!latestCompletedEventDate || eventDate < latestCompletedEventDate) return json({ error: "The satisfaction signal must be dated on or after the verified installation." }, 409);
      if (prior.some(event => event.action === "customer_review_request_ready_recorded")) return json({ error: "A review invitation is already scheduled for this project version." }, 409);
    }
    if (action === "long_term_care_follow_up_recorded") {
      if (!["180_days", "365_days"].includes(careHorizon ?? "")
        || !["system_use", "bill_review", "warranty_reminder", "changed_load", "ev_battery_interest", "property_expansion"].includes(careReason ?? "")) {
        return json({ error: "Choose a supported care interval and a specific customer need." }, 400);
      }
      if (!has("installation_confirmed")) {
        return json({ error: "Record an owner-confirmed completed installation before scheduling later customer care." }, 409);
      }
      if (prior.some(event => event.action === "long_term_care_follow_up_recorded" && event.care_horizon === careHorizon)) {
        return json({ error: "A follow-up for this interval is already recorded for this project version." }, 409);
      }
    }
    const commissionEligibility = action === "commission_payment_reconciled" ? text(body.commission_eligibility, 24) : null;
    const commissionStatus = action === "commission_payment_reconciled" ? text(body.commission_status, 24) : null;
    const commissionAmountRaw = action === "commission_payment_reconciled" ? text(body.commission_amount_aud, 24) : null;
    const commissionAmount = commissionAmountRaw && /^\d{1,7}(?:\.\d{1,2})?$/.test(commissionAmountRaw)
      ? Number(commissionAmountRaw).toFixed(2) : null;
    if (action === "commission_payment_reconciled") {
      const eligibilityStatusMatch = (commissionEligibility === "eligible" && ["expected", "invoice_issued", "received", "not_yet_due"].includes(commissionStatus ?? ""))
        || (commissionEligibility === "not_eligible" && commissionStatus === "not_applicable")
        || (commissionEligibility === "unconfirmed" && commissionStatus === "unknown");
      if (!eligibilityStatusMatch) return json({ error: "Choose a commission status consistent with verified eligibility." }, 400);
      if (commissionAmountRaw && (!commissionAmount || Number(commissionAmount) <= 0 || Number(commissionAmount) > 9999999.99)) return json({ error: "Enter a valid positive commission amount in AUD." }, 400);
      if (commissionStatus === "received" && (!commissionAmount || !eventDate)) return json({ error: "Record the amount and date when Mark actually received the commission." }, 400);
    }
    const paymentRequestStatus = paymentStatusRequired ? text(body.payment_request_status, 24) : null;
    if (paymentStatusRequired && !["issued", "not_issued", "unsure", "not_applicable"].includes(paymentRequestStatus ?? "")) {
      return json({ error: "Select whether Class A issued the final payment request through OpenSolar." }, 400);
    }
    if (action === "customer_acceptance_recorded" && record.events.some(event =>
      event.action === "customer_acceptance_recorded" && !packageMatches(event as unknown as Record<string, unknown>, pkg))) {
      return json({ error: "Another proposal version is already marked accepted. Review the existing acceptance before changing it." }, 409);
    }
    const allowed: Record<string, boolean> = {
      customer_acceptance_recorded: true,
      class_a_project_confirmed: has("customer_acceptance_recorded"),
      installer_handover_filed: has("customer_acceptance_recorded") && (has("class_a_project_confirmed")||noClassAIssueReported) && !hasProjectException,
      installation_date_recorded: has("installer_handover_filed"),
      installation_outcome_confirmed: has("installation_date_recorded"),
      final_payment_request_recorded: latestOutcome === "completed" || latestOutcome === "completed_with_issues",
      final_customer_payment_reconciled: latestPaymentRequestStatus === "issued",
      commission_payment_reconciled: has("final_customer_payment_reconciled"),
      aftercare_owner_review_task_recorded: (latestOutcome === "completed" || (latestOutcome === "completed_with_issues" && has("installation_confirmed"))) && !hasProjectException,
      project_cancellation_recorded: has("customer_acceptance_recorded") || has("class_a_project_confirmed"),
      project_dispute_recorded: has("customer_acceptance_recorded") || has("class_a_project_confirmed"),
      project_variation_referred: has("customer_acceptance_recorded") || has("class_a_project_confirmed"),
      installer_issue_referred: has("class_a_project_confirmed") || has("installation_outcome_confirmed"),
      project_exception_resolved: Boolean(exceptionToResolve),
      long_term_care_follow_up_recorded: has("installation_confirmed") && !hasProjectException,
      customer_review_request_ready_recorded: has("installation_confirmed") && !hasProjectException,
      customer_handover_share_authorized_recorded: (has("class_a_project_confirmed")||noClassAIssueReported) && !hasProjectException && !has("project_cancellation_recorded"),
      customer_handover_share_withdrawn_recorded: (has("class_a_project_confirmed")||noClassAIssueReported) && shareAuthorized,
    };
    if (!allowed[action]) return json({ error: "Complete the preceding verified project milestone before recording this step." }, 409);
    const singleUse = new Set(["customer_acceptance_recorded", "class_a_project_confirmed", "installer_handover_filed",
      "final_customer_payment_reconciled",
      "aftercare_owner_review_task_recorded", "project_cancellation_recorded"]);
    if (singleUse.has(action) && has(action)) return json({ error: "This milestone is already recorded for this exact proposal version." }, 409);
    if (action === "installation_date_recorded" && prior.some(event => event.action === action && event.event_date === eventDate)) {
      return json({ error: "That expected installation date is already recorded." }, 409);
    }
    if (action === "installation_outcome_confirmed" && prior.some(event =>
      event.action === action && event.event_date === eventDate && event.outcome === outcome)) {
      return json({ error: "That installation outcome is already recorded for this date." }, 409);
    }

    const latestShareAt = shareEvents.at(-1)?.recorded_at;
    const recordedAt = sharePermissionAction && latestShareAt && Number.isFinite(Date.parse(latestShareAt))
      ? new Date(Math.max(Date.now(), Date.parse(latestShareAt) + 1)).toISOString()
      : new Date().toISOString();
    const discriminator = action === "installation_date_recorded" ? String(eventDate)
      : action === "installation_outcome_confirmed" ? String(eventDate) + ":" + outcome
      : action === "final_payment_request_recorded" ? String(paymentRequestStatus)
      : action === "commission_payment_reconciled" ? String(commissionEligibility) + ":" + commissionStatus + ":" + reference
      : action === "installer_handover_filed" ? String(driveFolder) + ":" + reference
      : action === "project_exception_resolved" ? String(resolvesEventId) + ":" + reference
      : action === "long_term_care_follow_up_recorded" ? String(careHorizon) + ":" + String(careReason) + ":" + reference
      : action === "customer_review_request_ready_recorded" ? reviewDestinationUrl + ":" + reference
      : sharePermissionAction ? String(eventDate) + ":" + reference
      : ["project_dispute_recorded", "project_variation_referred", "installer_issue_referred"].includes(action) ? reference
      : action;
    const eventId = await milestoneId(id, pkg, action, discriminator);

    const projectLabel = pkg.opensolar_project_id + " · " + pkg.proposal_version;
    let projectTask: string | null = null;
    let projectTaskAt: string | null = null;
    if (action === "class_a_project_confirmed") {
      projectTask = "Energy project: file manual Class A handover to Drive — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "installer_handover_filed") {
      projectTask = "Energy project: record expected installation date — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "installation_date_recorded") {
      projectTask = "Energy project: confirm actual installation and payment-request status — " + projectLabel;
      projectTaskAt = nextMelbourneBusinessMorning(String(eventDate));
    } else if (action === "installation_outcome_confirmed") {
      if (outcome === "completed") projectTask = "Energy project: create owner aftercare review — " + projectLabel;
      else if (outcome === "completed_with_issues") projectTask = "Energy project: resolve installation issues with Class A — " + projectLabel;
      else if (outcome === "rescheduled" && eventDate) {
        projectTask = "Energy project: confirm actual installation and payment-request status — " + projectLabel;
        projectTaskAt = nextMelbourneBusinessMorning(String(eventDate));
      } else if (outcome === "rescheduled" || outcome === "not_installed") projectTask = "Energy project: record replacement installation date — " + projectLabel;
      else projectTask = "Energy project: verify installation status with Class A — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "aftercare_owner_review_task_recorded") {
      projectTask = "Energy project: aftercare owner review — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "project_cancellation_recorded") {
      projectTask = "Energy project: verify cancellation and close project reminders — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "project_dispute_recorded") {
      projectTask = "Energy project: review dispute and coordinate with Class A — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "project_variation_referred") {
      projectTask = "Energy project: refer proposed change to Class A — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "installer_issue_referred") {
      projectTask = "Energy project: route installation issue to Class A — " + projectLabel;
      projectTaskAt = recordedAt;
    } else if (action === "project_exception_resolved") {
      projectTask = latestOutcome === "completed_with_issues" && resolvesFinalProjectException
        ? "Energy project: create owner aftercare review — " + projectLabel
        : "Energy project: review next aftercare step — " + projectLabel;
      projectTaskAt = recordedAt;
    }
    const todayTransition = projectTask
      ? await readProjectTodayTransition(env, record.enquiry.opportunity_id, projectTask, projectTaskAt!)
      : null;
    if (projectTask && !todayTransition) {
      return json({ error: "A different owner Today action is already active. Complete or reschedule it before advancing this project milestone." }, 409);
    }

    const enterAftercare = ((action === "installation_outcome_confirmed" && outcome === "completed" && !hasProjectException)
      || (action === "project_exception_resolved" && latestOutcome === "completed_with_issues" && resolvesFinalProjectException))
      && !has("installation_confirmed");
    const installationConfirmedId = enterAftercare
      ? await milestoneId(id, pkg, "installation_confirmed", "owner-confirmed-installation") : null;
    const installationConfirmedJson = enterAftercare ? JSON.stringify({ workflow: "project_milestone/v1",
      action: "installation_confirmed", opensolar_project_id: pkg.opensolar_project_id,
      proposal_version: pkg.proposal_version, event_date: action === "installation_outcome_confirmed" ? eventDate : latestOutcomeEvent?.event_date ?? null,
      outcome: "completed", installation_outcome_event_id: action === "installation_outcome_confirmed" ? eventId : latestOutcomeEvent?.id ?? eventId,
      issue_resolution_evidence_reference: action === "project_exception_resolved" ? reference : null,
      evidence_reference: action === "installation_outcome_confirmed" ? reference : latestOutcomeEvent?.evidence_reference ?? reference,
      owner_confirmed: true, owner_email: owner.email,
      customer_contacted: false, payment_collected_by_energy_with_mark: false, recorded_at: recordedAt }) : null;
    // Only create the derived aftercare event if the verified installation
    // outcome event exists. A guarded/duplicate milestone may not be inserted.
    const insertInstallationConfirmed = enterAftercare
      ? env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) SELECT ?,?,?,'project_milestone_recorded',?,?,? WHERE EXISTS (SELECT 1 FROM activity_events WHERE id=? AND enquiry_id=?)")
        .bind(installationConfirmedId, id, record.enquiry.opportunity_id, titles.installation_confirmed, installationConfirmedJson, recordedAt, eventId, id)
      : null;
    const detailsJson = JSON.stringify({ workflow: "project_milestone/v1", action,
      opensolar_project_id: pkg.opensolar_project_id, proposal_version: pkg.proposal_version,
      event_date: eventDate, outcome, payment_request_status: paymentRequestStatus,
      commission_eligibility: commissionEligibility, commission_status: commissionStatus,
      commission_amount_aud: commissionAmount, resolves_event_id: resolvesEventId,
      care_horizon: careHorizon, care_reason: careReason,
      review_destination_url: reviewDestinationUrl,
      accepted_option: acceptedOption, acceptance_method: acceptanceMethod,
      share_authorized: action === "customer_handover_share_authorized_recorded" ? true : action === "customer_handover_share_withdrawn_recorded" ? false : null,
      drive_folder_url: driveFolder,
      evidence_reference: reference, owner_confirmed: true,
      owner_email: owner.email, customer_contacted: false, payment_collected_by_energy_with_mark: false,
      recorded_at: recordedAt });
    // An owner Today task could change between the read above and commit.
    // The SQL gate and the following task update run atomically in D1.batch.
    // IS handles both normal timestamps and an initially empty due date.
    const todayWhere = todayTransition
      ? " WHERE EXISTS (SELECT 1 FROM opportunities WHERE id=? AND next_action IS ? AND next_action_at IS ?)"
      : "";
    const insertMilestone = env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) SELECT ?,?,?,'project_milestone_recorded',?,?,?" + todayWhere)
      .bind(eventId, id, record.enquiry.opportunity_id, titles[action], detailsJson, recordedAt,
        ...(todayTransition ? [record.enquiry.opportunity_id, todayTransition.fromAction, todayTransition.fromAt] : []));
    const updateToday = todayTransition
      ? env.DB.prepare("UPDATE opportunities SET next_action=?,next_action_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND next_action IS ? AND next_action_at IS ? AND EXISTS (SELECT 1 FROM activity_events WHERE id=? AND enquiry_id=?)")
        .bind(todayTransition.toAction, todayTransition.toAt, record.enquiry.opportunity_id,
          todayTransition.fromAction, todayTransition.fromAt, eventId, id)
      : null;
    // D1 uses a single transaction for statements in batch: a failed project
    // write must not leave a separately advanced Today task.
    const canonicalProjectStage = action === "customer_acceptance_recorded" ? "project_accepted"
      : action === "project_cancellation_recorded" ? "project_cancelled"
      : enterAftercare ? "aftercare" : null;
    if (canonicalProjectStage || enterAftercare) {
      const updateProject = env.DB.prepare("UPDATE opportunities SET stage=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND EXISTS (SELECT 1 FROM activity_events WHERE id=? AND enquiry_id=?)")
        .bind(canonicalProjectStage ?? "aftercare", record.enquiry.opportunity_id, eventId, id);
      const statements = [insertMilestone];
      if (insertInstallationConfirmed) statements.push(insertInstallationConfirmed);
      const stageIndex = statements.length;
      statements.push(updateProject);
      if (updateToday) statements.push(updateToday);
      const results = await env.DB.batch(statements);
      if (Number(results[0]?.meta?.changes ?? 0) < 1) return json({ error: "This milestone was already submitted, or the owner Today task changed. Refresh the project before retrying." }, 409);
      if (Number(results[stageIndex]?.meta?.changes ?? 0) < 1) throw new Error("canonical_project_update_failed");
      if (updateToday && Number(results.at(-1)?.meta?.changes ?? 0) < 1) throw new Error("project_today_update_failed");
    } else if (updateToday) {
      const results = await env.DB.batch([insertMilestone, updateToday]);
      if (Number(results[0]?.meta?.changes ?? 0) < 1) return json({ error: "This milestone was already submitted, or the owner Today task changed. Refresh the project before retrying." }, 409);
      if (Number(results[1]?.meta?.changes ?? 0) < 1) throw new Error("project_today_update_failed");
    } else {
      const result = await insertMilestone.run();
      if (Number(result.meta?.changes ?? 0) < 1) return json({ error: "This exact project milestone was already submitted." }, 409);
    }
    const updated = await load(env, id);
    return json({ ok: true, recorded: true, customer_contacted: false, milestones: updated?.events ?? [] });
  } catch (error) {
    console.error("Project milestone update failed", error instanceof Error ? error.message : "unknown_error");
    return json({ error: "Project milestone could not be saved." }, 503);
  }
};

