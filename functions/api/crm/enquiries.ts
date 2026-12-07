import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { readAssessmentFollowUpDraft } from "../../follow-up-review.js";
import { assessmentAiSharingDecision } from "../../assessment-ai-handoff.js";
import { readOwnerCalculatorContext } from "../../owner-calculator-context.mjs";
import { validateOwnerTaskCompletion } from "./task-completion-policy.mjs";
import { groupLinkedProperties } from "./property-links-policy.mjs";

const json = (data: unknown, status = 200) => Response.json(data, {
  status,
  headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

async function isOwnerAccess(request: Request, env: Env): Promise<boolean> {
  if (!isOwnerApplicationHost(new URL(request.url).hostname)) return false;
  return (await requireOwner(request, env)) !== null;
}

type Enquiry = {
  id: string;
  reference: string;
  name: string;
  email: string;
  phone: string | null;
  interest: string;
  postcode: string | null;
  property_id: string | null;
  property_type: string | null;
  property_name: string | null;
  property_address: string | null;
  property_suburb: string | null;
  property_state: string | null;
  property_match_status: string | null;
  properties_json: string;
  message: string | null;
  calculator_snapshot_json: string | null;
  contact_preference: string;
  marketing_consent: number;
  marketing_consent_recorded_at: string | null;
  identity_review_required: number;
  status: string;
  created_at: string;
  do_not_contact: number;
  opportunity_id: string;
  stage: string;
  next_action: string;
  next_action_at: string;
  customer_progress: string;
  customer_progress_updated_at: string | null;
  bill_storage_consent: number;
  bill_storage_consent_recorded_at: string | null;
  assessment_ai_handoff_permission_details_json: string | null;
  assessment_ai_handoff_permission_recorded_at: string | null;
};

type BillDocument = { id: string; enquiry_id: string; filename: string; mime_type: string; byte_size: number; sha256: string; created_at: string; pdf_text_extraction_consent_recorded_at?: string | null };
type ActivityEvent = { id: string; enquiry_id: string; event_type: string; summary: string; details_json: string | null; occurred_at: string };
type LinkedPropertyRow = { opportunity_id: string; property_id: string; property_type: string; property_name: string | null; address_line: string | null; suburb: string | null; state: string | null; postcode: string | null; match_status: string | null; sort_order: number };

type Patch = {
  enquiry_id?: unknown;
  next_action?: unknown;
  next_action_at?: unknown;
  owner_note?: unknown;
  do_not_contact?: unknown;
  customer_progress?: unknown;
  complete_action?: unknown;
  completed_action?: unknown;
  completed_due_at?: unknown;
  completion_summary?: unknown;
  request_id?: unknown;
};

const allowedProgress = new Set([
  "bill_needed",
  "bill_received_processing",
  "missing_pages",
  "identity_or_technical_issue",
  "assessment_preparing",
  "awaiting_owner_review",
]);

function boundedText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length <= max ? clean : null;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await isOwnerAccess(request, env))) return json({ error: "Owner access required." }, 401);
  try {
    const focusEnquiry = new URL(request.url).searchParams.get("focus_enquiry");
    // Owner-only, parameter-bound access to a specific record outside the
    // ordinary 200-item CRM list. This does not expand public access.
    if (focusEnquiry !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(focusEnquiry))
      return json({ error: "Choose a valid customer enquiry reference." }, 400);
    const focusWhere = focusEnquiry ? "WHERE e.id = ?" : "";
    const statement = env.DB.prepare(`
      SELECT e.id, e.reference, e.name, e.email, e.phone, e.interest, COALESCE(pr.postcode, e.postcode) AS postcode, e.message,
             e.calculator_snapshot_json,
             o.property_id, COALESCE(pr.property_type, e.property_type) AS property_type,
             COALESCE(pr.property_name, e.property_name) AS property_name,
             COALESCE(pr.address_line, e.property_address) AS property_address,
             COALESCE(pr.suburb, e.property_suburb) AS property_suburb,
             COALESCE(pr.state, e.property_state) AS property_state, pr.match_status AS property_match_status,
             e.properties_json,
             e.contact_preference, e.marketing_consent, e.marketing_consent_recorded_at,
             e.identity_review_required, e.status, e.customer_progress, e.customer_progress_updated_at,
             e.bill_storage_consent, e.bill_storage_consent_recorded_at,
             (SELECT a.details_json FROM activity_events a WHERE a.enquiry_id = e.id AND a.event_type = 'customer_assessment_chatgpt_handoff_permission' ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1) AS assessment_ai_handoff_permission_details_json,
             (SELECT a.occurred_at FROM activity_events a WHERE a.enquiry_id = e.id AND a.event_type = 'customer_assessment_chatgpt_handoff_permission' ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1) AS assessment_ai_handoff_permission_recorded_at,
             e.created_at, p.do_not_contact,
             o.id AS opportunity_id, o.stage, o.next_action, o.next_action_at
      FROM enquiries e
      JOIN people p ON p.id = e.person_id
      JOIN opportunities o ON o.id = e.opportunity_id
      LEFT JOIN properties pr ON pr.id = o.property_id AND pr.person_id = o.person_id
      ${focusWhere}
      ORDER BY CASE WHEN lower(e.status) IN ('closed', 'closed_not_proceeding', 'declined', 'complete')
                OR lower(o.stage) IN ('closed', 'closed_not_proceeding', 'declined', 'complete') THEN 1 ELSE 0 END,
               CASE WHEN o.next_action_at IS NULL THEN 1 ELSE 0 END,
               datetime(o.next_action_at) ASC, e.created_at DESC
      LIMIT ${focusEnquiry ? 1 : 200}
    `);
    const result = focusEnquiry ? await statement.bind(focusEnquiry).all<Enquiry>() : await statement.all<Enquiry>();
    // Owner-linked properties are different from unverified properties submitted on an enquiry form.
    // Require the property record owner to match the opportunity's customer to prevent cross-customer disclosure.
    const linkedPropertyResult = await env.DB.prepare(`
      SELECT x.opportunity_id, p.id AS property_id, p.property_type, p.property_name,
             p.address_line, p.suburb, p.state, p.postcode, p.match_status, x.sort_order
      FROM (
        SELECT id AS opportunity_id, person_id, property_id, 0 AS sort_order
        FROM opportunities WHERE property_id IS NOT NULL
        UNION ALL
        SELECT op.opportunity_id, o.person_id, op.property_id, op.sort_order + 1 AS sort_order
        FROM opportunity_properties op JOIN opportunities o ON o.id = op.opportunity_id
      ) x
      JOIN properties p ON p.id = x.property_id AND p.person_id = x.person_id
      ORDER BY x.opportunity_id, x.sort_order, p.id
      LIMIT 5000
    `).all<LinkedPropertyRow>();
    const linkedPropertiesByOpportunity = groupLinkedProperties(linkedPropertyResult.results ?? []);
    const documents = await env.DB.prepare(`
      SELECT id, enquiry_id, filename, mime_type, byte_size, sha256, created_at
      FROM bill_documents
      ORDER BY created_at DESC
      LIMIT 2000
    `).all<BillDocument>();
    const activity = await env.DB.prepare(`
      SELECT id, enquiry_id, event_type, summary, details_json, occurred_at
      FROM activity_events
      ORDER BY occurred_at DESC
      LIMIT 2000
    `).all<ActivityEvent>();
    const byEnquiry = new Map<string, BillDocument[]>();
    for (const document of documents.results ?? []) {
      const items = byEnquiry.get(document.enquiry_id) ?? [];
      items.push(document);
      byEnquiry.set(document.enquiry_id, items);
    }
    const activityByEnquiry = new Map<string, ActivityEvent[]>();
    for (const event of activity.results ?? []) {
      const items = activityByEnquiry.get(event.enquiry_id) ?? [];
      items.push(event);
      activityByEnquiry.set(event.enquiry_id, items);
    }
    const consentByDocument = new Map<string, string>();
    for (const events of activityByEnquiry.values()) {
      for (const event of events) {
        if (event.event_type !== "customer_bill_documents_received" || !event.details_json) continue;
        try {
          const detail = JSON.parse(event.details_json) as { pdf_text_extraction_consent_files?: Array<{ id?: unknown; sha256?: unknown }>; pdf_text_extraction_consent_recorded_at?: unknown };
          const recordedAt = typeof detail.pdf_text_extraction_consent_recorded_at === "string" ? detail.pdf_text_extraction_consent_recorded_at : event.occurred_at;
          for (const file of detail.pdf_text_extraction_consent_files ?? []) if (typeof file.id === "string" && typeof file.sha256 === "string") consentByDocument.set(file.id, recordedAt);
        } catch { /* malformed consent metadata fails closed in the extraction endpoint */ }
      }
    }
    return json({ items: (result.results ?? []).map(item => {
      let properties: unknown[] = [];
      try { const parsed = JSON.parse(item.properties_json || "[]"); if (Array.isArray(parsed)) properties = parsed; } catch { /* malformed snapshots do not prevent other CRM work */ }
      const calculatorSnapshot = readOwnerCalculatorContext(item.calculator_snapshot_json);
      const ownerActivity = (activityByEnquiry.get(item.id) ?? []).slice(0, 25).map(event => {
        let ownerNote: string | null = null;
        let ownerDecision: Record<string, string> | null = null;
        const assessmentFollowUpDraft = event.event_type === "assessment_follow_up_prepared" && event.details_json
          ? readAssessmentFollowUpDraft(event.event_type, event.details_json, item.email)
          : null;
        if (event.event_type === "owner_conversation_logged" && event.details_json) {
          try {
            const details = JSON.parse(event.details_json) as { note?: unknown; decision?: unknown };
            if (typeof details.note === "string") ownerNote = details.note.slice(0, 2000);
            if (details.decision && typeof details.decision === "object" && !Array.isArray(details.decision)) {
              ownerDecision = Object.fromEntries(Object.entries(details.decision as Record<string, unknown>)
                .filter((entry): entry is [string, string] => typeof entry[1] === "string")
                .map(([key, value]) => [key, value.slice(0, 500)]));
            }
          } catch { /* malformed private note metadata does not break the CRM list */ }
        }
        return { id: event.id, event_type: event.event_type, summary: event.summary, occurred_at: event.occurred_at, owner_note: ownerNote, owner_decision: ownerDecision, assessment_follow_up_draft: assessmentFollowUpDraft };
      });
      return { ...item, calculator_snapshot_json: undefined, calculator_snapshot: calculatorSnapshot, assessment_ai_handoff_consent: { ...assessmentAiSharingDecision(item.assessment_ai_handoff_permission_details_json), recorded_at: item.assessment_ai_handoff_permission_recorded_at }, properties, linked_properties: linkedPropertiesByOpportunity.get(item.opportunity_id) ?? [], bill_documents: (byEnquiry.get(item.id) ?? []).map(file => ({ ...file, pdf_text_extraction_consent_recorded_at: file.mime_type === "application/pdf" ? consentByDocument.get(file.id) ?? null : null })), activity: ownerActivity };
    }), limit: focusEnquiry ? 1 : 200, focused_enquiry: focusEnquiry, focused_found: focusEnquiry ? (result.results ?? []).length === 1 : null }, 200);
  } catch (error) {
    console.error("CRM enquiry read failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The CRM could not be loaded." }, 503);
  }
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  // All owner CRM writes require a same-origin browser request, not just task completion.
  // Validate before reading the body or changing any customer record or contact preference.
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return json({ error: "Same-origin owner access required." }, 401);
  }
  if (!(await isOwnerAccess(request, env))) return json({ error: "Owner access required." }, 401);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return json({ error: "Update is too long." }, 413);
    let body: Patch;
    try { body = JSON.parse(raw) as Patch; } catch { return json({ error: "Invalid update." }, 400); }

    const enquiryId = boundedText(body.enquiry_id, 64);
    const nextAction = boundedText(body.next_action, 240);
    const dueAt = boundedText(body.next_action_at, 40);
    const ownerNote = boundedText(body.owner_note ?? "", 1000);
    if (!enquiryId || !/^[0-9a-f-]{36}$/i.test(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);

    if (body.complete_action !== undefined) {
      const value = validateOwnerTaskCompletion(body);
      if ("error" in value) return json({ error: value.error }, 400);
      const eventId = "owner-task-completed:" + value.requestId;
      const prior = await env.DB.prepare("SELECT enquiry_id,details_json FROM activity_events WHERE id=? LIMIT 1")
        .bind(eventId).first<{ enquiry_id: string; details_json: string | null }>();
      if (prior) {
        let saved: any = null;
        try { saved = JSON.parse(prior.details_json ?? "{}"); } catch { /* invalid saved evidence cannot be reused */ }
        return prior.enquiry_id === value.id && saved?.completed_action === value.completed &&
          saved?.completed_due_at === value.expectedDue && saved?.completion_summary === value.outcome &&
          saved?.next_action === value.next && saved?.next_action_at === value.due
          ? json({ ok: true, already_recorded: true }, 200)
          : json({ error: "This save reference is already associated with a different completion." }, 409);
      }
      const current = await env.DB.prepare(
        "SELECT e.id,e.opportunity_id,o.next_action,o.next_action_at FROM enquiries e JOIN opportunities o ON o.id=e.opportunity_id WHERE e.id=? LIMIT 1"
      ).bind(value.id).first<{ id: string; opportunity_id: string; next_action: string; next_action_at: string }>();
      if (!current) return json({ error: "Enquiry not found." }, 404);
      if (current.next_action !== value.completed || current.next_action_at !== value.expectedDue) {
        return json({ error: "The task or due date changed. Reload Today before completing it." }, 409);
      }
      const occurredAt = new Date().toISOString();
      const details = JSON.stringify({
        completed_action: value.completed, completed_due_at: value.expectedDue,
        completion_summary: value.outcome, evidence_class: "owner_reported",
        next_action: value.next, next_action_at: value.due,
      });
      // A new next action is required because the canonical opportunity columns are NOT NULL.
      // Restrict updates to the expected persisted task so stale browser views cannot overwrite it.
      const results = await env.DB.batch([
        env.DB.prepare(
          "UPDATE opportunities SET next_action=?,next_action_at=?,updated_at=? WHERE id=? AND next_action=? AND next_action_at=?"
        ).bind(value.next, value.due, occurredAt, current.opportunity_id, current.next_action, current.next_action_at),
        env.DB.prepare(
          "INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) " +
          "SELECT ?,e.id,o.id,'owner_task_completed',?,?,? FROM enquiries e JOIN opportunities o ON o.id=e.opportunity_id " +
          "WHERE e.id=? AND o.updated_at=? AND o.next_action=? AND o.next_action_at=?"
        ).bind(eventId, "Owner reported task completed: " + value.completed, details, occurredAt,
          value.id, occurredAt, value.next, value.due),
      ]);
      if (Number(results[0]?.meta?.changes ?? 0) !== 1 || Number(results[1]?.meta?.changes ?? 0) !== 1) {
        return json({ error: "The task changed while saving. Reload the current customer record." }, 409);
      }
      return json({ ok: true, occurred_at: occurredAt, evidence_class: "owner_reported" }, 200);
    }
    if (nextAction === null || !nextAction) return json({ error: "Enter the next action." }, 400);
    if (!dueAt || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:[.][0-9]{3})?Z$/.test(dueAt) || !Number.isFinite(Date.parse(dueAt))) return json({ error: "Choose a valid follow-up date and time." }, 400);
    if (ownerNote === null) return json({ error: "Shorten the internal note to 1,000 characters or less." }, 400);

    const enquiry = await env.DB.prepare(`
      SELECT e.id, e.opportunity_id, e.person_id, e.customer_progress, p.do_not_contact
      FROM enquiries e JOIN people p ON p.id = e.person_id
      WHERE e.id = ? LIMIT 1
    `)
      .bind(enquiryId)
      .first<{ id: string; opportunity_id: string; person_id: string; customer_progress: string; do_not_contact: number }>();
    if (!enquiry) return json({ error: "Enquiry not found." }, 404);

    if (body.do_not_contact !== undefined && typeof body.do_not_contact !== "boolean") {
      return json({ error: "Choose a valid contact preference." }, 400);
    }
    if (body.customer_progress !== undefined && (typeof body.customer_progress !== "string" || !allowedProgress.has(body.customer_progress))) {
      return json({ error: "Choose a valid customer progress update." }, 400);
    }
    const requestedDoNotContact = body.do_not_contact as boolean | undefined;
    const restrictionChanged = requestedDoNotContact !== undefined && Number(requestedDoNotContact) !== Number(enquiry.do_not_contact);
    const requestedProgress = body.customer_progress as string | undefined;
    const progressChanged = requestedProgress !== undefined && requestedProgress !== enquiry.customer_progress;
    if (restrictionChanged && !ownerNote) {
      return json({ error: "Add an internal note explaining the contact-preference change." }, 400);
    }
    if (progressChanged && !ownerNote) {
      return json({ error: "Add an internal note explaining the customer progress update." }, 400);
    }

    const occurredAt = new Date().toISOString();
    const summary = progressChanged
      ? "Owner updated customer-visible progress and recorded the reason"
      : restrictionChanged
      ? `Owner ${requestedDoNotContact ? "blocked" : "restored"} customer contact and recorded a reason`
      : ownerNote ? "Owner updated the next action and added an internal note" : "Owner updated the next action";
    const detail = JSON.stringify({
      next_action: nextAction,
      next_action_at: dueAt,
      do_not_contact: requestedDoNotContact ?? Number(enquiry.do_not_contact) === 1,
      contact_preference_changed: restrictionChanged,
      customer_progress: requestedProgress ?? enquiry.customer_progress,
      customer_progress_changed: progressChanged,
      owner_note: ownerNote || null,
    });
    const statements: D1PreparedStatement[] = [];
    if (restrictionChanged) {
      statements.push(env.DB.prepare("UPDATE people SET do_not_contact = ? WHERE id = ?")
        .bind(requestedDoNotContact ? 1 : 0, enquiry.person_id));
    }
    statements.push(env.DB.prepare("UPDATE opportunities SET next_action = ?, next_action_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .bind(nextAction, dueAt, enquiry.opportunity_id));
    if (progressChanged) {
      statements.push(env.DB.prepare("UPDATE enquiries SET customer_progress = ?, customer_progress_updated_at = ? WHERE id = ?")
        .bind(requestedProgress, occurredAt, enquiry.id));
    }
    statements.push(env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), enquiry.id, enquiry.opportunity_id, progressChanged ? "owner_customer_progress_updated" : restrictionChanged ? "owner_contact_preference_updated" : "owner_follow_up_updated", summary, detail, occurredAt));
    await env.DB.batch(statements);
    return json({ ok: true, updated_at: occurredAt }, 200);
  } catch (error) {
    console.error("CRM enquiry update failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The CRM update could not be saved." }, 503);
  }
};



