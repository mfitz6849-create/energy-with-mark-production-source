import { requireOwner, type Env } from "../../../_auth";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

type LinkRequest = { message_id?: unknown; enquiry_id?: unknown };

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
    if (new TextEncoder().encode(raw).byteLength > 4096) return json({ error: "The link request is too large." }, 413);
    let input: LinkRequest;
    try { input = JSON.parse(raw) as LinkRequest; } catch { return json({ error: "The link request is not valid JSON." }, 400); }
    const messageId = typeof input.message_id === "string" ? input.message_id.trim() : "";
    const enquiryId = typeof input.enquiry_id === "string" ? input.enquiry_id.trim() : "";
    if (!messageId || messageId.length > 200 || /[\u0000-\u001f\u007f]/.test(messageId)) return json({ error: "Choose a valid Inbox message." }, 400);
    if (!/^[0-9a-f-]{36}$/i.test(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);

    const message = await env.DB.prepare(`SELECT message_id, thread_id, folder_id, from_email, person_id, enquiry_id, attachments_json, received_at
      FROM lark_mail_messages WHERE message_id=? LIMIT 1`).bind(messageId)
      .first<{ message_id: string; thread_id: string | null; folder_id: string; from_email: string; person_id: string | null; enquiry_id: string | null; attachments_json: string; received_at: string | null }>();
    if (!message || message.folder_id !== "INBOX") return json({ error: "Only a synced Inbox message can be linked." }, 404);
    if (!message.from_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(message.from_email)) return json({ error: "The sender address is not suitable for identity matching." }, 409);
    let alreadyLinked = false;
    if (message.enquiry_id) {
      if (message.enquiry_id === enquiryId) alreadyLinked = true;
      else return json({ error: "This Inbox message is already linked to a different enquiry. Review the existing link before making changes." }, 409);
    }

    const enquiry = await env.DB.prepare(`SELECT e.id, e.person_id, e.opportunity_id, e.email, p.email AS person_email
      FROM enquiries e JOIN people p ON p.id=e.person_id WHERE e.id=? LIMIT 1`).bind(enquiryId)
      .first<{ id: string; person_id: string; opportunity_id: string; email: string; person_email: string }>();
    if (!enquiry) return json({ error: "The selected enquiry is not available." }, 404);
    const sender = message.from_email.trim().toLowerCase();
    if (sender !== enquiry.email.trim().toLowerCase() || sender !== enquiry.person_email.trim().toLowerCase()) {
      return json({ error: "The sender email does not exactly match the selected enquiry and CRM contact." }, 409);
    }
    if (message.person_id && message.person_id !== enquiry.person_id) return json({ error: "The stored contact match conflicts with the selected enquiry." }, 409);

    let attachmentCount = 0;
    try {
      const files = JSON.parse(message.attachments_json) as Array<{ is_inline?: boolean }>;
      if (Array.isArray(files)) attachmentCount = files.filter(file => !file.is_inline).length;
    } catch { /* malformed attachment metadata is not needed to link the message */ }
    const occurredAt = message.received_at || new Date().toISOString();
    if (!alreadyLinked) {
      const linked = await env.DB.prepare(`UPDATE lark_mail_messages SET person_id=?, enquiry_id=?
        WHERE message_id=? AND folder_id='INBOX' AND enquiry_id IS NULL`)
        .bind(enquiry.person_id, enquiry.id, message.message_id).run();
      if (Number(linked.meta.changes ?? 0) !== 1) {
        const current = await env.DB.prepare("SELECT enquiry_id FROM lark_mail_messages WHERE message_id=? LIMIT 1")
          .bind(message.message_id).first<{ enquiry_id: string | null }>();
        if (current?.enquiry_id === enquiry.id) alreadyLinked = true;
        else return json({ error: "The Inbox link changed while you were reviewing it. Reload the message list before trying again." }, 409);
      }
    }
    await env.DB.batch([
      env.DB.prepare(`UPDATE opportunities SET next_action='Review customer reply', next_action_at=?, updated_at=CURRENT_TIMESTAMP
        WHERE id=?`).bind(occurredAt, enquiry.opportunity_id),
      env.DB.prepare(`INSERT OR IGNORE INTO activity_events
        (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
        VALUES (?, ?, ?, 'customer_email_received', ?, ?, ?)`)
        .bind(`lark-inbound:${message.message_id}`, enquiry.id, enquiry.opportunity_id,
          "Customer email received; owner linked the reviewed Inbox message",
          JSON.stringify({ source: "owner_reviewed_lark_link", provider_message_id: message.message_id, thread_id: message.thread_id, attachment_count: attachmentCount }), occurredAt),
    ]);
    return json({ ok: true, already_linked: alreadyLinked, enquiry_id: enquiry.id, occurred_at: occurredAt }, 200);
  } catch (error) {
    console.error("Lark Inbox owner link failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The Inbox message could not be linked." }, 503);
  }
};

