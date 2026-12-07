import { ownerJsonWriteGuard } from "./owner-json-write-guard.mjs";
import { requireOwner, type Env } from "../../_auth";
import { evaluateProposalReadiness, parseProposalDirection, proposalReadinessEvidenceKeys, proposalReadinessHostAllowed } from "./proposal-readiness-policy.mjs";
import { listMatchedInboundAttachments } from "./inbound-evidence.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);
const asRecord = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

type EnquiryRow = { id: string; person_id: string; opportunity_id: string; status: string; property_id: string | null };
type EventRow = { id: string; details_json: string | null; occurred_at: string };
type EvidenceRow = { id: string; details_json: string | null; occurred_at: string };
type AssessmentRow = { request_id: string; status: string; report_sha256: string | null; sent_at: string | null };

async function owner(request: Request, env: Env) {
  return proposalReadinessHostAllowed(new URL(request.url).hostname) ? requireOwner(request, env) : null;
}

// Shared read-only source of truth for readiness and owner-only OpenSolar case packs.
export async function loadState(env: Env, enquiryId: string) {
  const enquiry = await env.DB.prepare(`
    SELECT e.id, e.person_id, e.opportunity_id, e.status, o.property_id
    FROM enquiries e JOIN opportunities o ON o.id=e.opportunity_id WHERE e.id=? LIMIT 1
  `).bind(enquiryId).first<EnquiryRow>();
  if (!enquiry) return null;

  const propertyCount = await env.DB.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT o.property_id AS property_id FROM opportunities o WHERE o.id=? AND o.property_id IS NOT NULL
      UNION SELECT op.property_id FROM opportunity_properties op WHERE op.opportunity_id=?
    )
  `).bind(enquiry.opportunity_id, enquiry.opportunity_id).first<{ count: number }>();

  let currentAssessment: { request_id: string; report_sha256: string; sent_at: string } | null = null;
  const tableRows = await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name IN ('assessment_delivery_queue','assessment_delivery_receipts')`).all<{ name: string }>();
  const tableNames = new Set((tableRows.results ?? []).map(row => row.name));
  if (tableNames.has("assessment_delivery_queue") && tableNames.has("assessment_delivery_receipts")) {
    const result = await env.DB.prepare(`
      SELECT q.request_id, q.status, r.report_sha256, r.sent_at
      FROM assessment_delivery_queue q
      LEFT JOIN assessment_delivery_receipts r ON r.request_id=q.request_id AND r.status='sent_confirmed'
      WHERE q.enquiry_id=? AND q.opportunity_id=?
      ORDER BY q.created_at DESC, q.request_id DESC LIMIT 1
    `).bind(enquiry.id, enquiry.opportunity_id).first<AssessmentRow>();
    if (result?.status === "sent_confirmed" && result.report_sha256 && result.sent_at) {
      currentAssessment = { request_id: result.request_id, report_sha256: result.report_sha256, sent_at: result.sent_at };
    }
  }

  const [evidenceRows, directionRow, billRows, mailRows] = await Promise.all([
    env.DB.prepare(`SELECT id, details_json, occurred_at FROM activity_events WHERE enquiry_id=? AND event_type='proposal_evidence_updated' ORDER BY occurred_at DESC, id DESC LIMIT 100`)
      .bind(enquiry.id).all<EvidenceRow>(),
    env.DB.prepare(`SELECT id, details_json, occurred_at FROM activity_events WHERE enquiry_id=? AND event_type='proposal_readiness_direction_recorded' ORDER BY occurred_at DESC, id DESC LIMIT 1`)
      .bind(enquiry.id).first<EventRow>(),
    env.DB.prepare(`SELECT id FROM bill_documents WHERE enquiry_id=?`).bind(enquiry.id).all<{ id: string }>(),
    env.DB.prepare(`SELECT message_id, folder_id, enquiry_id, subject, from_name, from_email, received_at, attachments_json FROM lark_mail_messages WHERE folder_id='INBOX' AND enquiry_id=? AND lower(from_email)=(SELECT lower(email) FROM enquiries WHERE id=?) ORDER BY received_at DESC LIMIT 25`)
      .bind(enquiry.id, enquiry.id).all<{ message_id: string; folder_id: string; enquiry_id: string; subject: string; from_name: string; from_email: string; received_at: string | null; attachments_json: string }>(),
  ]);

  const evidenceByKey = new Map<string, Record<string, unknown>>();
  for (const event of evidenceRows.results ?? []) {
    try {
      const details = JSON.parse(event.details_json ?? "") as Record<string, unknown>;
      const key = typeof details.evidence_key === "string" ? details.evidence_key : "";
      if (details.workflow !== "proposal_evidence_checklist/v1" || !Object.hasOwn(proposalReadinessEvidenceKeys, key) || evidenceByKey.has(key)) continue;
      evidenceByKey.set(key, { evidence_key: key, status: details.status, source_reference: details.source_reference ?? null, owner_note: details.owner_note ?? null, updated_at: event.occurred_at });
    } catch { /* malformed timeline details are ignored */ }
  }

  let directionRecord: Record<string, unknown> | null = null;
  if (directionRow) {
    try {
      const details = JSON.parse(directionRow.details_json ?? "") as Record<string, unknown>;
      if (details.workflow === "proposal_readiness_direction/v1") directionRecord = { ...details, updated_at: directionRow.occurred_at };
    } catch { /* malformed timeline details are ignored */ }
  }
  let emailSourceLinked = false;
  if (directionRecord?.channel === "email" && typeof directionRecord.source_reference === "string") {
    const found = await env.DB.prepare(`SELECT 1 AS found FROM lark_mail_messages WHERE message_id=? AND (enquiry_id=? OR person_id=?) AND lower(from_email)=(SELECT lower(email) FROM enquiries WHERE id=?) LIMIT 1`)
      .bind(directionRecord.source_reference, enquiry.id, enquiry.person_id, enquiry.id).first<{ found: number }>();
    emailSourceLinked = Boolean(found);
  }

  const evidence = [...evidenceByKey.values()];
  const billDocumentIds = (billRows.results ?? []).map(row => row.id);
  const readiness = evaluateProposalReadiness({
    enquiryOpen: !["closed", "closed_not_proceeding", "declined", "complete"].includes(enquiry.status.toLowerCase()),
    propertyCount: Number(propertyCount?.count ?? 0),
    currentAssessment,
    directionRecord,
    evidence,
    billDocumentIds,
    emailSourceLinked,
  });
  return {
    enquiry_id: enquiry.id,
    person_id: enquiry.person_id,
    opportunity_id: enquiry.opportunity_id,
    property_count: Number(propertyCount?.count ?? 0),
    current_assessment: currentAssessment,
    direction: directionRecord,
    evidence,
    evidence_keys: proposalReadinessEvidenceKeys,
    bill_document_ids: billDocumentIds,
    mail_sources: (mailRows.results ?? []).map(row => ({ message_id: row.message_id, subject: row.subject, from_name: row.from_name, from_email: row.from_email, received_at: row.received_at })),
    inbound_attachments: listMatchedInboundAttachments(mailRows.results ?? []),
    readiness,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await owner(request, env))) return json({ error: "Owner access required." }, 401);
  const enquiryId = new URL(request.url).searchParams.get("enquiry")?.trim() ?? "";
  if (!isId(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);
  try {
    const state = await loadState(env, enquiryId);
    return state ? json(state) : json({ error: "Enquiry not found." }, 404);
  } catch (error) {
    console.error("Proposal readiness read failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Proposal readiness could not be checked." }, 503);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ownerUser = await owner(request, env);
  if (!ownerUser) return json({ error: "Owner access required." }, 401);
  const writeGuard = ownerJsonWriteGuard(request);
  if (!writeGuard.ok) return json({ error: writeGuard.error }, writeGuard.status);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return json({ error: "Direction record is too long." }, 413);
    let body: Record<string, unknown>;
    try { body = asRecord(JSON.parse(raw)); } catch { return json({ error: "Enter valid JSON." }, 400); }
    const enquiryId = typeof body.enquiry_id === "string" ? body.enquiry_id.trim() : "";
    if (!isId(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);
    const parsed = parseProposalDirection(body);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const state = await loadState(env, enquiryId);
    if (!state) return json({ error: "Enquiry not found." }, 404);
    const needsAssessmentAuthority = ["formal_proposal", "conditional_design"].includes(parsed.value.direction);
    if (needsAssessmentAuthority && !state.current_assessment) return json({ error: "A current assessment must be confirmed in the Lark Sent folder before recording proposal authority." }, 409);
    if (parsed.value.channel === "email") {
      const linked = await env.DB.prepare(`SELECT 1 AS found FROM lark_mail_messages WHERE message_id=? AND (enquiry_id=? OR person_id=?) AND lower(from_email)=(SELECT lower(email) FROM enquiries WHERE id=?) LIMIT 1`)
        .bind(parsed.value.source_reference, state.enquiry_id, state.person_id, state.enquiry_id).first<{ found: number }>();
      if (!linked) return json({ error: "Choose an email already linked to this customer and enquiry." }, 409);
    }
    const occurredAt = new Date().toISOString();
    const details = JSON.stringify({
      workflow: "proposal_readiness_direction/v1",
      ...parsed.value,
      assessment_request_id: state.current_assessment?.request_id ?? null,
      assessment_report_sha256: state.current_assessment?.report_sha256 ?? null,
      assessment_sent_at: state.current_assessment?.sent_at ?? null,
      owner_email: ownerUser.email,
      recorded_at: occurredAt,
      customer_message_sent: false,
    });
    await env.DB.prepare(`INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
      VALUES (?, ?, ?, 'proposal_readiness_direction_recorded', ?, ?, ?)`)
      .bind(crypto.randomUUID(), state.enquiry_id, state.opportunity_id,
        `Proposal direction recorded — ${parsed.value.direction_label}${parsed.value.reminder_agreed ? " · customer-agreed reminder recorded" : ""}`, details, occurredAt).run();
    const refreshed = await loadState(env, enquiryId);
    return json({ ok: true, message_sent: false, ...refreshed }, 200);
  } catch (error) {
    console.error("Proposal readiness update failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Proposal readiness could not be saved." }, 503);
  }
};

