import { ownerJsonWriteGuard } from "../owner-json-write-guard.mjs";
import { requireOwner, type Env } from "../../../_auth";
import { parseLarkMessageTime } from "../../../lark-message-time.mjs";
import { getLarkAccessToken } from "../../../lark-access-token.mjs";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const APP_ID = "cli_aa51193ab178de2b";
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

type Message = {
  message_id?: string;
  thread_id?: string;
  folder_id?: string;
  message_state?: number;
  subject?: string;
  head_from?: { mail_address?: string; name?: string };
  to?: Array<{ mail_address?: string; name?: string }>;
  internal_date?: string;
  body_plain_text?: string;
  body_preview?: string;
  attachments?: Array<{ id?: string; filename?: string; attachment_type?: number; is_inline?: boolean; cid?: string }>;
};

type EnquiryLink = { id: string; person_id: string; opportunity_id: string; email: string };

function decode64(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
}

function decodeBody(value: string | undefined): string {
  if (!value) return "";
  try { return new TextDecoder().decode(decode64(value)); }
  catch { return value.slice(0, 20000); }
}

function apiError(payload: { code?: number | string }, status: number): never {
  throw new Error(`mail_${payload.code ?? status}`);
}

async function uniqueEnquiryForEmail(env: Env, email: string): Promise<EnquiryLink | null> {
  if (!email) return null;
  const result = await env.DB.prepare(`SELECT id, person_id, opportunity_id, email FROM enquiries
    WHERE lower(email)=? ORDER BY created_at DESC LIMIT 2`).bind(email).all<EnquiryLink>();
  return result.results?.length === 1 ? result.results[0] : null;
}

async function enquiryForSentThread(env: Env, threadId: string | undefined, senderEmail: string): Promise<EnquiryLink | null> {
  if (!threadId || !senderEmail) return null;
  const result = await env.DB.prepare(`SELECT DISTINCT e.id, e.person_id, e.opportunity_id, e.email
    FROM lark_mail_messages m JOIN enquiries e ON e.id=m.enquiry_id
    WHERE m.folder_id='SENT' AND m.thread_id=? AND lower(e.email)=? LIMIT 2`)
    .bind(threadId, senderEmail).all<EnquiryLink>();
  return result.results?.length === 1 ? result.results[0] : null;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!HOSTS.has(new URL(request.url).hostname.toLowerCase()) || !(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  const guard = ownerJsonWriteGuard(request);
  if (!guard.ok) return json({ error: guard.error }, guard.status);
  try {
    // Only a deliberate same-origin JSON owner action can initiate Inbox/Sent
    // reconciliation. Never treat a malformed request as implicit Inbox sync.
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 1200) return json({ error: "Sync request is too large." }, 413);
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return json({ error: "Choose Inbox or Sent using the CRM." }, 400); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "Choose Inbox or Sent." }, 400);
    const requestedFolder = (parsed as {folder?:unknown}).folder;
    if (requestedFolder !== "INBOX" && requestedFolder !== "SENT") return json({ error: "Choose Inbox or Sent." }, 400);
    // Schemas come from the 26 approved migrations, not mailbox activity.
    const schema = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('lark_mail_messages','assessment_delivery_receipts')").all<{name:string}>();
    const tables = new Set((schema.results ?? []).map(x=>x.name));
    if (!tables.has("lark_mail_messages") || !tables.has("assessment_delivery_receipts"))
      return json({ error: "The mailbox database schema is not ready. Check the Production migration record; no sync started." }, 503);
    const accessToken = await getLarkAccessToken(env.DB, env.LARK_APP_SECRET, APP_ID, { requiredScopes: ["mail:user_mailbox.message:readonly"] });
    const headers = { authorization: `Bearer ${accessToken}`, accept: "application/json" };
    const listUrl = new URL("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages");
    listUrl.searchParams.set("page_size", "20");
    listUrl.searchParams.set("folder_id", requestedFolder);
    const listResponse = await fetch(listUrl, { headers });
    const listPayload = await listResponse.json() as { code?: number; data?: { items?: Array<Message | string> } };
    if (!listResponse.ok || listPayload.code !== 0) apiError(listPayload, listResponse.status);
    const listed = listPayload.data?.items ?? [];
    // Lark returns message IDs as strings in the list API. Keep object support for
    // compatible API variants, but never discard the documented string form.
    const ids = listed.map(message => typeof message === "string" ? message : message.message_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 20);
    let messages: Message[] = [];
    if (ids.length) {
      const selectedResponse = await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages/batch_get", {
        method: "POST",
        headers: { ...headers, "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({ format: requestedFolder === "SENT" ? "metadata" : "plain_text_full", message_ids: ids }),
      });
      const selectedPayload = await selectedResponse.json() as { code?: number; data?: { messages?: Message[] } };
      if (!selectedResponse.ok || selectedPayload.code !== 0) apiError(selectedPayload, selectedResponse.status);
      const selected = selectedPayload.data?.messages ?? [];
      if (requestedFolder === "SENT") {
        const customerMessageIds: string[] = [];
        for (const message of selected) {
          if (!message.message_id || !ids.includes(message.message_id) || message.to?.length !== 1) continue;
          const recipient = (message.to[0].mail_address ?? "").trim().toLowerCase();
          if (!recipient) continue;
          const [person, enquiry] = await Promise.all([
            env.DB.prepare("SELECT id FROM people WHERE lower(email)=? LIMIT 1").bind(recipient).first<{ id: string }>(),
            env.DB.prepare("SELECT id FROM enquiries WHERE lower(email)=? ORDER BY created_at DESC LIMIT 1").bind(recipient).first<{ id: string }>(),
          ]);
          if (person || enquiry) customerMessageIds.push(message.message_id);
        }
        if (customerMessageIds.length) {
          const bodyResponse = await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages/batch_get", {
            method: "POST",
            headers: { ...headers, "content-type": "application/json; charset=utf-8" },
            body: JSON.stringify({ format: "plain_text_full", message_ids: customerMessageIds }),
          });
          const bodyPayload = await bodyResponse.json() as { code?: number; data?: { messages?: Message[] } };
          if (!bodyResponse.ok || bodyPayload.code !== 0) apiError(bodyPayload, bodyResponse.status);
          const bodies = bodyPayload.data?.messages ?? [];
          const metadataById = new Map(selected.filter((message): message is Message => typeof message !== "string" && typeof message.message_id === "string").map(message => [message.message_id!, message]));
          messages = bodies.map(message => {
            const metadata = message.message_id ? metadataById.get(message.message_id) : undefined;
            return { ...metadata, ...message,
              internal_date: message.internal_date ?? metadata?.internal_date,
              folder_id: message.folder_id ?? metadata?.folder_id ?? requestedFolder,
              to: message.to?.length ? message.to : metadata?.to,
              attachments: message.attachments?.length ? message.attachments : metadata?.attachments };
          });
        }
      } else {
        messages = selected;
      }
    }

    const syncedAt = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];
    let matchedCount = 0;
    let syncedMessageCount = 0;
    const seenMessageIds = new Set<string>();
    for (const message of messages) {
      const messageId = message.message_id;
      if (!messageId || !ids.includes(messageId) || seenMessageIds.has(messageId)) continue;
      seenMessageIds.add(messageId);
      const fromEmail = (message.head_from?.mail_address ?? "").trim().toLowerCase();
      const sentTo = requestedFolder === "SENT" && message.to?.length === 1 ? (message.to[0].mail_address ?? "").trim().toLowerCase() : "";
      const matchEmail = requestedFolder === "SENT" ? sentTo : fromEmail;
      const person = matchEmail ? await env.DB.prepare("SELECT id FROM people WHERE lower(email)=? LIMIT 1").bind(matchEmail).first<{ id: string }>() : null;
      const enquiry = requestedFolder === "INBOX"
        ? (await enquiryForSentThread(env, message.thread_id, matchEmail)) ?? await uniqueEnquiryForEmail(env, matchEmail)
        : await uniqueEnquiryForEmail(env, matchEmail);
      if (requestedFolder === "SENT" && !person && !enquiry) continue;
      if (person || enquiry) matchedCount += 1;
      const receivedAt = parseLarkMessageTime(message.internal_date);
      statements.push(env.DB.prepare(`INSERT INTO lark_mail_messages
        (message_id, thread_id, folder_id, subject, from_email, from_name, to_json, received_at, body_text, attachments_json, person_id, enquiry_id, synced_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(message_id) DO UPDATE SET thread_id=excluded.thread_id, folder_id=excluded.folder_id,
        subject=excluded.subject, from_email=excluded.from_email, from_name=excluded.from_name,
        to_json=excluded.to_json, received_at=excluded.received_at, body_text=excluded.body_text,
        attachments_json=excluded.attachments_json, person_id=excluded.person_id, enquiry_id=excluded.enquiry_id, synced_at=excluded.synced_at`)
        .bind(messageId, message.thread_id ?? null, message.folder_id ?? requestedFolder, (message.subject ?? "").slice(0, 998),
          fromEmail, (message.head_from?.name ?? "").slice(0, 250), JSON.stringify(message.to ?? []), receivedAt,
          decodeBody(message.body_plain_text || message.body_preview).slice(0, 20000),
          JSON.stringify((message.attachments ?? []).slice(0, 50).map(({ id, filename, attachment_type, is_inline, cid }) => ({ id, filename, attachment_type, is_inline, cid }))),
          person?.id ?? null, enquiry?.id ?? null, syncedAt));
      syncedMessageCount += 1;

      if (requestedFolder === "INBOX" && enquiry) {
        const inboundEventId = `lark-inbound:${messageId}`;
        const priorInboundEvent = await env.DB.prepare("SELECT id FROM activity_events WHERE id=? LIMIT 1")
          .bind(inboundEventId).first<{ id: string }>();
        if (!priorInboundEvent) {
          statements.push(env.DB.prepare(`UPDATE opportunities SET next_action='Review customer reply', next_action_at=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=?`).bind(receivedAt ?? syncedAt, enquiry.opportunity_id));
          statements.push(env.DB.prepare(`INSERT OR IGNORE INTO activity_events
          (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
          VALUES (?, ?, ?, 'customer_email_received', ?, ?, ?)`)
          .bind(inboundEventId, enquiry.id, enquiry.opportunity_id,
            "Customer email received; open the linked mailbox message to review",
            JSON.stringify({ source: "lark_inbox_sync", provider_message_id: messageId, thread_id: message.thread_id ?? null,
              attachment_count: (message.attachments ?? []).filter(file => !file.is_inline).length }), receivedAt ?? syncedAt));
        }
      }

      if (requestedFolder === "SENT") {
        const receipt = await env.DB.prepare(`SELECT request_id, enquiry_id, opportunity_id, recipient_email, subject, report_filename, report_sha256, sent_at
          FROM assessment_delivery_receipts WHERE provider_message_id=? AND status='accepted_by_lark' LIMIT 1`).bind(messageId)
          .first<{ request_id: string; enquiry_id: string; opportunity_id: string; recipient_email: string; subject: string; report_filename: string; report_sha256: string; sent_at: string }>();
        if (receipt) {
          const bodyText = decodeBody(message.body_plain_text || message.body_preview);
          const hasReport = (message.attachments ?? []).some(file => file.filename === receipt.report_filename && !file.is_inline);
          const exactMatch = sentTo === receipt.recipient_email && (message.subject ?? "") === receipt.subject && hasReport && /(?:no purchase obligation|no obligation to proceed|does not create (?:a )?purchase obligation)/i.test(bodyText);
          // A missing or invalid Lark message timestamp cannot establish that
          // the approved assessment was actually sent. Keep it pending.
          if (exactMatch && receivedAt) {
            const confirmedAt = receivedAt;
            statements.push(env.DB.prepare(`UPDATE assessment_delivery_receipts SET status='sent_confirmed', confirmed_at=? WHERE request_id=? AND status='accepted_by_lark'`).bind(confirmedAt, receipt.request_id));
            statements.push(env.DB.prepare(`INSERT OR IGNORE INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
              VALUES (?, ?, ?, 'assessment_sent', ?, ?, ?)`)
              .bind(`assessment:${receipt.request_id}`, receipt.enquiry_id, receipt.opportunity_id, `Approved assessment PDF ${receipt.report_filename} confirmed in Sent`, JSON.stringify({ source: "owner_approved_assessment_send", provider_message_id: messageId, report_filename: receipt.report_filename, report_sha256: receipt.report_sha256, sent_at: confirmedAt }), confirmedAt));
            const opportunity = await env.DB.prepare("SELECT stage FROM opportunities WHERE id=? LIMIT 1").bind(receipt.opportunity_id).first<{ stage: string }>();
            if (opportunity && ["enquiry_received", "assessment_preparing", "awaiting_owner_review"].includes(opportunity.stage)) {
              statements.push(env.DB.prepare("UPDATE opportunities SET stage='assessment_sent', updated_at=CURRENT_TIMESTAMP WHERE id=? AND stage=?").bind(receipt.opportunity_id, opportunity.stage));
            }
          }
        }
      }
    }
    if (statements.length) await env.DB.batch(statements);
    await env.DB.prepare("UPDATE lark_mail_connection SET last_synced_at=?, last_error_code=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(syncedAt).run();
    return json({ synced_count: syncedMessageCount, listed_count: listed.length, matched_sender_count: matchedCount, folder: requestedFolder, synced_at: syncedAt, provider_folder_read: true, crm_schema_mutated: false });
  } catch (error) {
    const code = error instanceof Error ? error.message : "sync_failed";
    const safeCode = /^[a-z_]+_[a-z0-9_-]+$/i.test(code) ? code.slice(0, 48) : "sync_failed";
    const needsReauthorization = safeCode === "refresh_expired" || safeCode === "reauthorization_required" || safeCode.startsWith("oauth_") || /^refresh_http_\\d{3}_20064$/.test(safeCode);
    if (needsReauthorization) {
      try { await env.DB.prepare("UPDATE lark_mail_connection SET status='reauthorization_required', last_error_code=?, updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(safeCode).run(); } catch { /* migration may not be available */ }
    } else if (safeCode !== "refresh_in_progress") {
      try { await env.DB.prepare("UPDATE lark_mail_connection SET last_error_code=?, updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(safeCode).run(); } catch { /* status write is best effort */ }
    }
    console.error("Lark inbox sync failed", safeCode);
    return json({ error: safeCode === "mailbox_not_connected" ? "Connect the approved mailbox first." : "The latest inbox sync did not complete.", code: safeCode }, 502);
  }
};


