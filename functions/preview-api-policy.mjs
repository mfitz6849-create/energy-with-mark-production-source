import { hasAssessmentAiHandoffConsent } from "./assessment-ai-handoff.js";
import { stage3cAccess, stage3cReadReportList } from "./preview-stage3c-policy.mjs";
// Explicit Preview-only API policy. Even an isolated, fully-migrated Preview
// database must not unlock live customer messaging, OAuth or arbitrary writes.
const LOCAL_READS = new Set([
  "/api/health",
  "/api/crm/enquiries",
  "/api/crm/today-summary",
  "/api/crm/owner-availability",
  "/api/crm/anonymous-activity",
]);
// Stage 2 opens only owner-authenticated, synthetic-only, read-only views.
// This opt-in is Preview-only; no assessment or proposal mutation is allowed.
const SYNTHETIC_READ_ROUTES = new Map([
  ["/api/crm/assessment-brief", "enquiry"],
  ["/api/crm/assessment-report", "enquiry_id"],
  ["/api/crm/proposal-readiness", "enquiry"],
  ["/api/crm/proposal-lifecycle", "enquiry"],
]);
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function isApprovedFictionalPreviewRead(url, env) {
  if (env?.EWM_PREVIEW_STAGE2_READS !== "enabled") return false;
  const key = SYNTHETIC_READ_ROUTES.get(url.pathname);
  if (!key || [...url.searchParams.keys()].length !== 1 ||
      !url.searchParams.has(key)) return false;
  const enquiryId = url.searchParams.get(key) ?? "";
  return isApprovedSyntheticRecord(enquiryId, env);
}

export async function isApprovedSyntheticRecord(enquiryId, env) {
  if (!ID_PATTERN.test(enquiryId) || !env?.DB || typeof env.DB.prepare !== "function") return false;
  try {
    // No actual customer record content is returned to the middleware caller.
    // Match only deliberately retained synthetic, unsubscribed test subjects.
    const row = await env.DB.prepare(
      "SELECT name,email,phone,message,marketing_consent FROM enquiries WHERE id=? LIMIT 1"
    ).bind(enquiryId).first();
    return /^EWM FICTIONAL TEST [A-Z0-9 -]{1,60}$/.test(String(row?.name ?? "")) &&
      /^ewm-fictional-[a-z0-9-]{3,60}@example\.invalid$/.test(String(row?.email ?? "")) &&
      (row?.phone === null || row?.phone === "") &&
      Number(row?.marketing_consent) === 0 &&
      String(row?.message ?? "").startsWith("FICTIONAL PREVIEW TEST - NO CONTACT");
  } catch {
    return false;
  }
}

// Stage 3A: only this retained fictional acceptance record may receive an
// explicitly reversible, INTERNAL follow-up action edit in Preview.
// No assessment/proposal creation, customer status or consent changes.
const STAGE3_TEST_ENQUIRY_ID = "f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9";
const STAGE3_KEYS = new Set(["enquiry_id", "next_action", "next_action_at", "owner_note"]);
const STAGE3_NOTE = "FICTIONAL PREVIEW TEST - INTERNAL FOLLOW-UP ONLY";

export async function isApprovedSyntheticFollowUpUpdate(request, env) {
  if (env?.EWM_PREVIEW_STAGE3_INTERNAL_FOLLOWUP !== "enabled") return false;
  const url = new URL(request.url);
  if (url.search || !request.headers.get("content-type")?.toLowerCase().includes("application/json") ||
      request.headers.get("origin") !== url.origin) return false;
  try {
    const raw = await request.clone().text();
    if (!raw || raw.length > 2_000) return false;
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== STAGE3_KEYS.size ||
        Object.keys(body).some(key => !STAGE3_KEYS.has(key)) ||
        body.enquiry_id !== STAGE3_TEST_ENQUIRY_ID ||
        !/^EWM FICTIONAL TEST - [A-Z0-9 -]{1,90}$/.test(body.next_action || "") ||
        body.owner_note !== STAGE3_NOTE ||
        typeof body.next_action_at !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(body.next_action_at) ||
        !Number.isFinite(Date.parse(body.next_action_at))) return false;
    const canonicalDue = body.next_action_at.includes(".")
      ? body.next_action_at : body.next_action_at.replace(/Z$/, ".000Z");
    if (new Date(body.next_action_at).toISOString() !== canonicalDue) return false;
    return isApprovedSyntheticRecord(body.enquiry_id, env);
  } catch {
    return false;
  }
}

// Stage 3B is a separate, default-OFF, synthetic-only intake and internal
// assessment handoff exercise. It does not send the handoff to ChatGPT.
// Never treat this fictional opt-in as real customer consent.
const ASSESSMENT_TEST_ID = "6ea70b37-d96a-4e8a-95bc-6b84322fd32e";
const ASSESSMENT_TEST_NAME = "EWM FICTIONAL TEST ASSESSMENT";
const ASSESSMENT_TEST_EMAIL = "ewm-fictional-assessment-stage3b@example.invalid";
const ASSESSMENT_TEST_KEYS = new Set([
  "submission_id", "name", "email", "interest", "property_type",
  "property_name", "message", "contact_preference", "marketing_consent",
  "assessment_ai_handoff_consent", "consent", "website",
]);

export function isSyntheticAssessmentPreviewIntake(value) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === ASSESSMENT_TEST_KEYS.size &&
    Object.keys(value).every(key => ASSESSMENT_TEST_KEYS.has(key)) &&
    value.submission_id === ASSESSMENT_TEST_ID &&
    value.name === ASSESSMENT_TEST_NAME &&
    value.email === ASSESSMENT_TEST_EMAIL &&
    value.interest === "Free personal energy assessment" &&
    value.property_type === "farm" &&
    value.property_name === "EWM TEST SITE ASSESSMENT" &&
    value.message === "FICTIONAL PREVIEW TEST - NO CONTACT" &&
    value.contact_preference === "email" &&
    value.marketing_consent === "no" &&
    value.assessment_ai_handoff_consent === "yes" &&
    value.consent === "yes" && value.website === "" &&
    isFictionalPreviewEnquiry({ ...value, assessment_ai_handoff_consent: "no" });
}

export async function isSyntheticAssessmentPreviewHandoff(url, env) {
  if (env?.EWM_PREVIEW_STAGE3B_ASSESSMENT !== "enabled" ||
      url.pathname !== "/api/crm/assessment-brief" ||
      url.searchParams.size !== 2 ||
      !url.searchParams.has("enquiry") ||
      url.searchParams.get("handoff") !== "chatgpt") return false;
  const id = url.searchParams.get("enquiry");
  if (!ID_PATTERN.test(id ?? "") || !env?.DB?.prepare) return false;
  try {
    const row = await env.DB.prepare(
      "SELECT name,email,phone,message,marketing_consent,interest FROM enquiries WHERE id=? LIMIT 1"
    ).bind(id).first();
    if (row?.name !== ASSESSMENT_TEST_NAME ||
        row?.email !== ASSESSMENT_TEST_EMAIL ||
        row?.interest !== "Free personal energy assessment" ||
        !isApprovedAssessmentFake(row)) return false;
    const event = await env.DB.prepare(
      "SELECT details_json FROM activity_events WHERE enquiry_id=? AND event_type='customer_assessment_chatgpt_handoff_permission' ORDER BY occurred_at DESC,id DESC LIMIT 1"
    ).bind(id).first();
    return hasAssessmentAiHandoffConsent(event?.details_json);
  } catch {
    return false;
  }
}

function isApprovedAssessmentFake(row) {
  return (row.phone === null || row.phone === "") &&
    Number(row.marketing_consent) === 0 &&
    typeof row.message === "string" &&
    row.message.startsWith("FICTIONAL PREVIEW TEST - NO CONTACT");
}

const CALCULATION_ONLY = new Set([
  "/api/solar-estimate",
  "/api/detailed-estimate",
]);
const FAKE_KEYS = new Set([
  "submission_id", "name", "email", "phone", "interest", "postcode",
  "property_type", "property_name", "property_address", "property_suburb",
  "property_state", "property_sector", "properties", "message",
  "contact_preference", "marketing_consent", "assessment_ai_handoff_consent",
  "consent", "website",
]);

export function isFictionalPreviewEnquiry(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !FAKE_KEYS.has(key))) return false;
  if (!/^EWM FICTIONAL TEST [A-Z0-9 -]{1,40}$/.test(value.name || "") ||
      !/^ewm-fictional-[a-z0-9-]{3,50}@example\.invalid$/.test(value.email || "") ||
      !/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(value.submission_id || "")) return false;
  if (value.phone != null && value.phone !== "") return false;
  if (value.contact_preference !== "email" || value.consent !== "yes") return false;
  if (![undefined, false, "no"].includes(value.marketing_consent) ||
      ![undefined, false, "no"].includes(value.assessment_ai_handoff_consent)) return false;
  if (value.website != null && value.website !== "") return false;
  if (value.message !== "FICTIONAL PREVIEW TEST - NO CONTACT") return false;
  if (value.property_address || value.property_suburb || value.property_state) return false;
  if (value.property_name && !/^EWM TEST SITE [A-Z0-9 -]{1,40}$/.test(value.property_name)) return false;
  if (value.properties !== undefined) {
    if (!Array.isArray(value.properties) || value.properties.length < 2 ||
        value.properties.length > 5) return false;
    for (const site of value.properties) {
      if (!site || typeof site !== "object" || Array.isArray(site) ||
          Object.keys(site).some(k => !["property_type","property_name","property_address","property_suburb","property_state","postcode"].includes(k)) ||
          !/^EWM TEST SITE [A-Z0-9 -]{1,40}$/.test(site.property_name || "") ||
          site.property_address || site.property_suburb || site.property_state) return false;
    }
  }
  return true;
}

export async function previewApiAccess(request, env) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if(method==='GET'&&url.pathname==='/api/crm/assessment-report'){
    // Stage 3C grants only its own synthetic report-list read. Otherwise
    // preserve the pre-existing Stage 2 synthetic-read authorization path.
    if(await stage3cReadReportList(url,env)){
      return {allowed:true,mode:'synthetic_stage3c_report_list'};
    }
  }
  if(method==='POST'&&['/api/crm/assessment-report','/api/crm/assessment-review'].includes(url.pathname)){
    return await stage3cAccess(request,env)
      ? {allowed:true,mode:'synthetic_stage3c_report_review'}
      : {allowed:false,reason:'synthetic_stage3c_not_authorized'};
  }
  if (method === "GET" && url.pathname === "/api/crm/assessment-brief" &&
      url.searchParams.has("handoff")) {
    const approved = await isSyntheticAssessmentPreviewHandoff(url, env);
    return approved
      ? { allowed: true, mode: "synthetic_stage3b_handoff" }
      : { allowed: false, reason: "synthetic_assessment_handoff_not_authorized" };
  }
  if (method === "POST" && url.pathname === "/api/enquiries" &&
      env?.EWM_PREVIEW_STAGE3B_ASSESSMENT === "enabled") {
    const origin = request.headers.get("origin");
    if (origin !== url.origin ||
        !request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return { allowed: false, reason: "synthetic_assessment_intake_not_authorized" };
    }
    try {
      const raw = await request.clone().text();
      if (raw.length > 3_000 ||
          !isSyntheticAssessmentPreviewIntake(JSON.parse(raw))) {
        return { allowed: false, reason: "synthetic_assessment_intake_not_authorized" };
      }
      return { allowed: true, mode: "synthetic_stage3b_intake" };
    } catch {
      return { allowed: false, reason: "synthetic_assessment_intake_not_authorized" };
    }
  }
  if (method === "GET" && SYNTHETIC_READ_ROUTES.has(url.pathname)) {
    const approved = await isApprovedFictionalPreviewRead(url, env);
    return approved
      ? { allowed: true, mode: "synthetic_stage2_read" }
      : { allowed: false, reason: "synthetic_preview_read_not_authorized" };
  }
  if (method === "PATCH" && url.pathname === "/api/crm/enquiries") {
    const approved = await isApprovedSyntheticFollowUpUpdate(request, env);
    return approved
      ? { allowed: true, mode: "synthetic_stage3_followup" }
      : { allowed: false, reason: "synthetic_preview_write_not_authorized" };
  }
  // The owner-only Release Evidence route is a SELECT-only preflight.
  // Keep it behind middleware's verified Preview D1 gate and the route's
  // Cloudflare Access JWT, with no query parameters or write methods.
  // Only the existing Cloudflare Access sign-in redirect is permitted here.
  // This does not authenticate a request or bypass requireOwner; it simply
  // allows the owner to reach the configured Access login from Preview.
  if (method === "GET" && url.pathname === "/api/crm/owner-session") {
    const dest = url.searchParams.get("return");
    const validReturn = new Set(["/crm/", "/crm/preview-report-test", "/crm/preview-assessment-test"]);
    if ((url.searchParams.size === 0 || (url.searchParams.size === 1 && validReturn.has(dest))) &&
        !url.hash) {
      return { allowed: true, mode: "owner_access_login_redirect" };
    }
    return { allowed: false, reason: "owner_session_return_not_authorized" };
  }
  if (method === "GET" && url.pathname === "/api/crm/release-evidence") {
    return url.search
      ? { allowed: false, reason: "release_evidence_query_not_authorized" }
      : { allowed: true, mode: "owner_read_only_release_evidence" };
  }
  if (method === "GET" && LOCAL_READS.has(url.pathname)) {
    return { allowed: true, mode: "read_only" };
  }
  if (method === "POST" && CALCULATION_ONLY.has(url.pathname)) {
    return { allowed: true, mode: "calculation_only" };
  }
  if (method === "POST" && url.pathname === "/api/enquiries" &&
      env?.EWM_PREVIEW_FICTIONAL_INTAKE === "enabled") {
    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return { allowed: false, reason: "fictional_intake_invalid" };
    }
    try {
      const raw = await request.clone().text();
      if (raw.length > 12_000 || !isFictionalPreviewEnquiry(JSON.parse(raw))) {
        return { allowed: false, reason: "fictional_intake_invalid" };
      }
      return { allowed: true, mode: "fictional_intake" };
    } catch {
      return { allowed: false, reason: "fictional_intake_invalid" };
    }
  }
  return { allowed: false, reason: "preview_external_actions_disabled" };
}
