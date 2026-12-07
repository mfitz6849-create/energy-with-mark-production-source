import { ownerJsonWriteGuard } from "./owner-json-write-guard.mjs";
import { requireOwner, type Env } from "../../_auth";
import { parseProposalEvidenceUpdate } from "./proposal-evidence-policy.mjs";
import { proposalReadinessHostAllowed } from "./proposal-readiness-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!proposalReadinessHostAllowed(new URL(request.url).hostname)) {
    return json({ error: "Owner access required." }, 401);
  }
  try {
    const owner = await requireOwner(request, env);
    if (!owner) return json({ error: "Owner access required." }, 401);
    const writeGuard = ownerJsonWriteGuard(request);
    if (!writeGuard.ok) return json({ error: writeGuard.error }, writeGuard.status);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return json({ error: "Evidence update is too long." }, 413);
    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "Enter a valid evidence update." }, 400);
      body = parsed as Record<string, unknown>;
    } catch {
      return json({ error: "Enter valid JSON." }, 400);
    }

    const enquiryId = typeof body.enquiry_id === "string" ? body.enquiry_id.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);
    const update = parseProposalEvidenceUpdate(body);
    if (!update.ok) return json({ error: update.error }, 400);

    const enquiry = await env.DB.prepare(`
      SELECT e.id, e.opportunity_id
      FROM enquiries e
      JOIN opportunities o ON o.id = e.opportunity_id
      WHERE e.id = ? LIMIT 1
    `).bind(enquiryId).first<{ id: string; opportunity_id: string }>();
    if (!enquiry) return json({ error: "Enquiry not found." }, 404);

    const occurredAt = new Date().toISOString();
    const details = JSON.stringify({
      workflow: "proposal_evidence_checklist/v1",
      ...update.value,
      updated_by: owner.email,
      customer_message_sent: false,
    });
    await env.DB.prepare(`
      INSERT INTO activity_events
        (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
      VALUES (?, ?, ?, 'proposal_evidence_updated', ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      enquiry.id,
      enquiry.opportunity_id,
      `Proposal evidence: ${update.value.evidence_title} — ${update.value.status_label}`,
      details,
      occurredAt,
    ).run();
    return json({ ok: true, updated_at: occurredAt, message_sent: false }, 200);
  } catch (error) {
    console.error("Proposal evidence update failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The proposal evidence update could not be saved." }, 503);
  }
};
