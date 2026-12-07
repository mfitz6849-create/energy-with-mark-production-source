import { withApprovedEmailSignature } from "../../../owner-signature.mjs";
import { requireOwner, type Env } from "../../../_auth";
import { getLarkAccessToken } from "../../../lark-access-token.mjs";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const MAILBOX = "mark@energywithmark.com.au";
const READ_SCOPE = "mail:user_mailbox.message:readonly";
const SEND_SCOPE = "mail:user_mailbox.message:send";
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64url(bytes: Uint8Array): string {
  return base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function messageId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/^<|>$/g, "");
  return cleaned.length <= 998 && /^[\x21-\x3a\x3c-\x7e]+$/.test(cleaned) && cleaned.includes("@") ? `<${cleaned}>` : null;
}

function replySubject(value: string): string {
  const trimmed = value.trim();
  return /^(re|aw|sv)\s*:/i.test(trimmed) ? trimmed : `Re: ${trimmed}`;
}

type MailToken = { access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; scope?: string };
type MailEnvelope = { code?: number | string; error?: string; msg?: string; data?: MailToken } & MailToken;

async function accessToken(env: Env, _connection: {
  access_token_ciphertext: string; access_token_iv: string; refresh_token_ciphertext: string; refresh_token_iv: string;
  access_token_expires_at: string; refresh_token_expires_at: string | null; granted_scopes: string;
}): Promise<string> {
  return getLarkAccessToken(env.DB, env.LARK_APP_SECRET, undefined, { requiredScopes: [READ_SCOPE, SEND_SCOPE] });
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (!HOSTS.has(url.hostname.toLowerCase()) || !origin) return json({ error: "Same-origin owner access required." }, 401);
  try {
    const originUrl = new URL(origin);
    if (originUrl.protocol !== "https:" || originUrl.host.toLowerCase() !== url.host.toLowerCase()) return json({ error: "Same-origin owner access required." }, 401);
  } catch { return json({ error: "Same-origin owner access required." }, 401); }
  if (!(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return json({ error: "A JSON request is required." }, 415);
  if (Number(request.headers.get("content-length") || 0) > 12_000) return json({ error: "The reply is too large." }, 413);

  let requestId = "";
  let attemptStarted = false;
  try {
    const input = await request.json() as { request_id?: unknown; confirmed?: unknown; message_id?: unknown; body?: unknown };
    requestId = typeof input.request_id === "string" ? input.request_id : "";
    const sourceMessageId = typeof input.message_id === "string" ? input.message_id.trim() : "";
    const body = withApprovedEmailSignature(typeof input.body === "string" ? input.body.trim() : "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return json({ error: "A unique reply approval ID is required." }, 400);
    if (input.confirmed !== true) return json({ error: "Review and confirm the exact reply before sending." }, 400);
    if (!sourceMessageId || sourceMessageId.length > 200 || /[\r\n]/.test(sourceMessageId)) return json({ error: "Choose a valid Inbox message to reply to." }, 400);
    if (!body || body.length > 8_000) return json({ error: "Enter a reply of 1 to 8,000 characters." }, 400);
    if (!env.LARK_APP_SECRET) return json({ error: "Lark Mail is not configured." }, 503);

    const source = await env.DB.prepare(`SELECT m.message_id, m.thread_id, m.subject, m.from_email, m.person_id, m.enquiry_id,
        e.id AS matched_enquiry_id, e.email AS enquiry_email, e.opportunity_id, e.contact_consent, e.contact_preference, p.do_not_contact
      FROM lark_mail_messages m
      LEFT JOIN enquiries e ON e.id=m.enquiry_id
      LEFT JOIN people p ON p.id=COALESCE(e.person_id,m.person_id)
      WHERE m.message_id=? AND m.folder_id='INBOX' LIMIT 1`).bind(sourceMessageId)
      .first<{ message_id: string; thread_id: string | null; subject: string; from_email: string; person_id: string | null;
        enquiry_id: string | null; matched_enquiry_id: string | null; enquiry_email: string | null; opportunity_id: string | null; contact_consent: number | null;
        contact_preference: string | null; do_not_contact: number | null }>();
    if (!source || !source.from_email || !source.matched_enquiry_id || !source.enquiry_email) return json({ error: "A reply requires an Inbox message linked to a CRM enquiry. Sync the message and verify its match first." }, 409);
    const recipient = source.from_email.trim().toLowerCase();
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(recipient)) return json({ error: "The original sender address is unavailable. Nothing was sent." }, 409);
    if (recipient !== source.enquiry_email.trim().toLowerCase()) return json({ error: "The synced sender does not match the linked CRM enquiry. Review the match before replying." }, 409);
    if (Number(source.do_not_contact) === 1) return json({ error: "This CRM contact is marked do not contact. Nothing was sent." }, 403);
    if (Number(source.contact_consent) !== 1 || source.contact_preference !== "email") return json({ error: "This enquiry does not have permission for email contact. Nothing was sent." }, 403);

    const connection = await env.DB.prepare(`SELECT status, access_token_ciphertext, access_token_iv, refresh_token_ciphertext,
      refresh_token_iv, access_token_expires_at, refresh_token_expires_at, granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1`)
      .first<{ status: string; access_token_ciphertext: string; access_token_iv: string; refresh_token_ciphertext: string; refresh_token_iv: string;
        access_token_expires_at: string; refresh_token_expires_at: string | null; granted_scopes: string }>();
    if (!connection || connection.status !== "connected") return json({ error: "Connect the approved Lark mailbox first." }, 409);
    const grantedScopes = connection.granted_scopes.split(/\s+/);
    if (!grantedScopes.includes(READ_SCOPE) || !grantedScopes.includes(SEND_SCOPE)) return json({ error: "The approved Lark mailbox is missing required read or send permission." }, 409);

    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lark_mail_reply_attempts (
      request_id TEXT PRIMARY KEY,
      source_message_id TEXT NOT NULL,
      enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_sha256 TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sending','sent','uncertain')),
      provider_draft_id TEXT,
      provider_message_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).run();
    const fingerprint = JSON.stringify({ source_message_id: sourceMessageId, enquiry_id: source.matched_enquiry_id, recipient, subject: replySubject(source.subject), body });
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprint));
    const bodySha256 = Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, "0")).join("");
    const existing = await env.DB.prepare("SELECT body_sha256, status, provider_message_id FROM lark_mail_reply_attempts WHERE request_id=? LIMIT 1").bind(requestId)
      .first<{ body_sha256: string; status: string; provider_message_id: string | null }>();
    if (existing) {
      if (existing.body_sha256 !== bodySha256) return json({ error: "This approval ID was already used for different reply content." }, 409);
      if (existing.status === "sent") return json({ already_sent: true, sent: true, provider_message_id: existing.provider_message_id });
      return json({ error: "This reply attempt is already recorded. Check Lark Sent; do not retry automatically." }, 409);
    }

    const token = await accessToken(env, connection);
    const headers = { authorization: `Bearer ${token}`, accept: "application/json" };
    const originalResponse = await fetch(`https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages/${encodeURIComponent(sourceMessageId)}?format=metadata`, { headers });
    const originalPayload = await originalResponse.json() as { code?: number; data?: { message?: { message_id?: string; thread_id?: string; subject?: string; smtp_message_id?: string; references?: string; head_from?: { mail_address?: string } } } };
    const original = originalPayload.data?.message;
    if (!originalResponse.ok || originalPayload.code !== 0 || !original || original.message_id !== sourceMessageId) return json({ error: "The original message could not be verified in Lark. Nothing was sent." }, 409);
    if ((original.head_from?.mail_address ?? "").trim().toLowerCase() !== recipient) return json({ error: "The original sender changed since sync. Sync again before replying." }, 409);
    if ((original.subject ?? "") !== source.subject) return json({ error: "The original subject changed since sync. Sync again before replying." }, 409);
    const inReplyTo = messageId(original.smtp_message_id);
    if (!inReplyTo) return json({ error: "Lark did not provide a safe email-thread identifier. Reply is unavailable; no message was sent." }, 409);
    const priorReferences = typeof original.references === "string" ? original.references.replace(/[\r\n\t]/g, " ").trim().slice(-800) : "";
    const references = [...new Set([...priorReferences.match(/<[^<>\s]+@[^<>\s]+>/g) ?? [], inReplyTo])].join(" ").slice(-998);
    const subject = replySubject(source.subject).slice(0, 180);
    const encodedSubject = `=?UTF-8?B?${base64(new TextEncoder().encode(subject))}?=`;
    const encodedBody = base64(new TextEncoder().encode(body.replace(/\r\n?/g, "\n"))).match(/.{1,76}/g)?.join("\n") ?? "";
    const eml = [
      `From: Energy With Mark <${MAILBOX}>`, `To: ${recipient}`, `Subject: ${encodedSubject}`,
      `In-Reply-To: ${inReplyTo}`, `References: ${references}`,
      "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", encodedBody, "",
    ].join("\n");

    const attempt = await env.DB.prepare(`INSERT OR IGNORE INTO lark_mail_reply_attempts
      (request_id, source_message_id, enquiry_id, recipient_email, subject, body_sha256, status)
      VALUES (?, ?, ?, ?, ?, ?, 'sending')`)
      .bind(requestId, sourceMessageId, source.matched_enquiry_id, recipient, subject, bodySha256).run();
    if (Number(attempt.meta?.changes ?? 0) !== 1) return json({ error: "This reply approval is already in progress or recorded. Check Lark Sent; do not retry automatically." }, 409);
    attemptStarted = true;
    const draftResponse = await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts", {
      method: "POST", headers: { ...headers, "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ raw: base64url(new TextEncoder().encode(eml)), ...(original.thread_id ? { thread_id: original.thread_id } : {}) }),
    });
    const draftPayload = await draftResponse.json() as { code?: number; data?: { draft?: { id?: string; draft_id?: string }; draft_id?: string } };
    const draftId = draftPayload.data?.draft?.id ?? draftPayload.data?.draft?.draft_id ?? draftPayload.data?.draft_id;
    if (!draftResponse.ok || draftPayload.code !== 0 || !draftId) throw new Error("draft_unconfirmed");
    await env.DB.prepare("UPDATE lark_mail_reply_attempts SET provider_draft_id=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?").bind(draftId, requestId).run();
    const sendResponse = await fetch(`https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts/${encodeURIComponent(draftId)}/send`, {
      method: "POST", headers,
    });
    const sendPayload = await sendResponse.json() as { code?: number; data?: { message_id?: string; thread_id?: string } };
    const sentId = sendPayload.data?.message_id;
    if (!sendResponse.ok || sendPayload.code !== 0 || !sentId) throw new Error("send_unconfirmed");
    await env.DB.batch([
      env.DB.prepare("UPDATE lark_mail_reply_attempts SET status='sent', provider_message_id=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?").bind(sentId, requestId),
      env.DB.prepare(`INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
        VALUES (?, ?, ?, 'email_sent', ?, ?, CURRENT_TIMESTAMP)`)
        .bind(crypto.randomUUID(), source.matched_enquiry_id, source.opportunity_id, `Reply sent to ${recipient}`, JSON.stringify({ purpose: "service_response", in_reply_to_message_id: sourceMessageId, provider_message_id: sentId, thread_id: original.thread_id ?? source.thread_id })),
    ]);
    return json({ sent: true, recipient, subject, source_message_id: sourceMessageId, provider_message_id: sentId, thread_id: original.thread_id ?? source.thread_id, delivery_status: "accepted_by_lark" });
  } catch (error) {
    if (attemptStarted && requestId) {
      try { await env.DB.prepare("UPDATE lark_mail_reply_attempts SET status='uncertain', updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'").bind(requestId).run(); } catch { /* retain no-retry semantics */ }
      console.error("Lark reply outcome requires reconciliation", requestId);
      return json({ error: "The reply outcome is uncertain. Check Lark Sent before taking any further action; the system will not retry this approval automatically." }, 502);
    }
    const code = error instanceof Error ? error.message : "reply_failed";
    console.error("Lark reply request failed before sending", /^[a-z0-9_-]{1,48}$/i.test(code) ? code : "reply_failed");
    if (code === "refresh_expired" || code === "refresh_failed" || code === "required_scope_missing") return json({ error: "Lark authorization needs reconnecting. No reply was sent." }, 409);
    return json({ error: "The reply could not be prepared. No message was sent." }, 502);
  }
};
