import { requireOwner, type Env } from "../../_auth";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const CHANNELS = new Set(["phone", "email", "in_person", "other"]);
const OUTCOMES = new Set(["conversation_held", "no_answer", "callback_requested", "customer_needs_time", "declined", "other"]);
const NEXT_STEPS = new Set(["prepare_class_a_proposal", "technical_design_installer_review", "gather_evidence", "alternative_assessment", "follow_up_later", "no_change", "declined", "discussion_continues"]);
const DECISION_FIELD_LIMITS: Record<string, number> = {
  customer_goal: 300, preferred_option: 300, cost_expectations: 240, funding_preference: 180,
  decision_makers: 240, target_timing: 180, backup_future_loads: 300, constraints: 300,
  concerns: 300, missing_documents: 300, preferred_contact_timing: 180, customer_evidence: 500,
};
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

type Input = {
  enquiry_id?: unknown;
  request_id?: unknown;
  channel?: unknown;
  outcome?: unknown;
  occurred_at?: unknown;
  note?: unknown;
  next_action?: unknown;
  next_action_at?: unknown;
  customer_goal?: unknown;
  preferred_option?: unknown;
  cost_expectations?: unknown;
  funding_preference?: unknown;
  decision_makers?: unknown;
  target_timing?: unknown;
  backup_future_loads?: unknown;
  constraints?: unknown;
  concerns?: unknown;
  missing_documents?: unknown;
  chosen_next_step?: unknown;
  preferred_contact_timing?: unknown;
  customer_evidence?: unknown;
};

function boundedText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length <= max ? clean : null;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (!HOSTS.has(url.hostname.toLowerCase()) || !origin) return json({ error: "Same-origin owner access required." }, 401);
  try {
    const originUrl = new URL(origin);
    if (originUrl.protocol !== "https:" || originUrl.host.toLowerCase() !== url.host.toLowerCase()) return json({ error: "Same-origin owner access required." }, 401);
  } catch {
    return json({ error: "Same-origin owner access required." }, 401);
  }
  if (!(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return json({ error: "A JSON request is required." }, 415);

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 8192) return json({ error: "The conversation record is too large." }, 413);
    let input: Input;
    try { input = JSON.parse(raw) as Input; } catch { return json({ error: "The conversation record is not valid JSON." }, 400); }
    const enquiryId = boundedText(input.enquiry_id, 64);
    const requestId = boundedText(input.request_id, 64);
    const channel = typeof input.channel === "string" ? input.channel : "";
    const outcome = typeof input.outcome === "string" ? input.outcome : "";
    const note = boundedText(input.note ?? "", 2000);
    const nextAction = boundedText(input.next_action ?? "", 240);
    const nextActionAt = boundedText(input.next_action_at ?? "", 40);
    const occurredAt = boundedText(input.occurred_at, 40);
    const decision: Record<string, string | null> = {};
    for (const [field, limit] of Object.entries(DECISION_FIELD_LIMITS)) decision[field] = boundedText(input[field as keyof Input] ?? "", limit);
    const chosenNextStep = typeof input.chosen_next_step === "string" ? input.chosen_next_step : "";
    if (input.chosen_next_step !== undefined && typeof input.chosen_next_step !== "string") return json({ error: "Choose a valid customer-stated next step." }, 400);
    if (!enquiryId || !/^[0-9a-f-]{36}$/i.test(enquiryId)) return json({ error: "Choose a valid customer enquiry." }, 400);
    if (!requestId || !/^[0-9a-f-]{36}$/i.test(requestId)) return json({ error: "The conversation could not be saved safely. Reload the CRM and try again." }, 400);
    if (!CHANNELS.has(channel) || !OUTCOMES.has(outcome)) return json({ error: "Choose a valid conversation type and outcome." }, 400);
    if (note === null || (!note && outcome === "other")) return json({ error: "Add a short internal note for this conversation outcome." }, 400);
    if (!occurredAt || !Number.isFinite(Date.parse(occurredAt))) return json({ error: "Choose a valid conversation date and time." }, 400);
    if (Object.values(decision).some(value => value === null)) return json({ error: "Shorten the decision details and try again." }, 400);
    if (chosenNextStep && !NEXT_STEPS.has(chosenNextStep)) return json({ error: "Choose a valid customer-stated next step." }, 400);
    if (outcome === "conversation_held" && (!decision.customer_evidence || !chosenNextStep)) {
      return json({ error: "For a discussion or substantive written exchange, record brief customer evidence and the customer-stated next step. Unknown details can stay blank." }, 400);
    }
    if (chosenNextStep === "follow_up_later" && (!nextAction || !nextActionAt)) return json({ error: "For a later follow-up, enter the agreed action and due time." }, 400);
    if (nextAction === null || nextActionAt === null) return json({ error: "Shorten the follow-up details and try again." }, 400);
    if (Boolean(nextAction) !== Boolean(nextActionAt)) return json({ error: "Enter both a next action and its due date, or leave both blank." }, 400);
    if (nextActionAt && (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:[.][0-9]{3})?Z$/.test(nextActionAt) || !Number.isFinite(Date.parse(nextActionAt)))) return json({ error: "Choose a valid follow-up date and time." }, 400);

    const enquiry = await env.DB.prepare(`SELECT e.id, e.opportunity_id FROM enquiries e WHERE e.id=? LIMIT 1`)
      .bind(enquiryId).first<{ id: string; opportunity_id: string }>();
    if (!enquiry) return json({ error: "The customer enquiry is not available." }, 404);
    const eventId = `owner-conversation:${requestId}`;
    const prior = await env.DB.prepare("SELECT enquiry_id FROM activity_events WHERE id=? LIMIT 1")
      .bind(eventId).first<{ enquiry_id: string }>();
    if (prior) {
      if (prior.enquiry_id !== enquiry.id) return json({ error: "This save reference is already used for a different enquiry." }, 409);
      return json({ ok: true, already_recorded: true }, 200);
    }

    const channelLabel: Record<string, string> = { phone: "phone call", email: "email exchange", in_person: "in-person conversation", other: "conversation" };
    const outcomeLabel: Record<string, string> = {
      conversation_held: "discussion held", no_answer: "no answer", callback_requested: "customer requested a callback",
      customer_needs_time: "customer needs time", declined: "customer declined", other: "other outcome",
    };
    const details = JSON.stringify({ channel, outcome, note: note || null, decision: { ...decision, chosen_next_step: chosenNextStep || null } });
    const statements: D1PreparedStatement[] = [
      env.DB.prepare(`INSERT OR IGNORE INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
        VALUES (?, ?, ?, 'owner_conversation_logged', ?, ?, ?)`)
        .bind(eventId, enquiry.id, enquiry.opportunity_id, `Owner logged ${channelLabel[channel]} — ${outcomeLabel[outcome]}`, details, new Date(occurredAt).toISOString()),
    ];
    if (nextAction && nextActionAt) {
      statements.push(env.DB.prepare("UPDATE opportunities SET next_action=?, next_action_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(nextAction, nextActionAt, enquiry.opportunity_id));
    }
    const results = await env.DB.batch(statements);
    if (Number(results[0]?.meta?.changes ?? 0) !== 1) {
      const concurrent = await env.DB.prepare("SELECT enquiry_id FROM activity_events WHERE id=? LIMIT 1").bind(eventId).first<{ enquiry_id: string }>();
      if (concurrent?.enquiry_id !== enquiry.id) return json({ error: "The conversation record changed while saving. Reload the CRM before retrying." }, 409);
      return json({ ok: true, already_recorded: true }, 200);
    }
    return json({ ok: true, occurred_at: new Date(occurredAt).toISOString() }, 200);
  } catch (error) {
    console.error("CRM conversation save failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The conversation could not be saved." }, 503);
  }
};

