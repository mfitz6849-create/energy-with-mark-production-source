import { requireOwner, type Env } from "../../../_auth";
import { getLarkAccessToken } from "../../../lark-access-token.mjs";
import { cleanInboundAttachmentFilename, detectBillDocumentMime, hasBillStorageConsent } from "./_attachment-import-policy.mjs";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const READ_SCOPE = "mail:user_mailbox.message:readonly";
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" },
});

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function validDownloadUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const trusted = ["larksuite.com", "larksuitecdn.com", "larksuite-cdn.com", "feishu.cn"]
      .some(domain => host === domain || host.endsWith(`.${domain}`));
    return url.protocol === "https:" && trusted ? url : null;
  } catch { return null; }
}

async function getAccessToken(env: Env, _row: {
  access_token_ciphertext: string; access_token_iv: string; refresh_token_ciphertext: string; refresh_token_iv: string;
  access_token_expires_at: string; refresh_token_expires_at: string | null; granted_scopes: string;
}): Promise<string> {
  return getLarkAccessToken(env.DB, env.LARK_APP_SECRET, undefined, { requiredScopes: [READ_SCOPE] });
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!HOSTS.has(url.hostname.toLowerCase()) || !(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  const messageId = url.searchParams.get("message_id")?.trim() ?? "";
  const attachmentId = url.searchParams.get("attachment_id")?.trim() ?? "";
  if (!messageId || messageId.length > 200 || /[\r\n]/.test(messageId) || !/^[A-Za-z0-9._:-]{1,160}$/.test(attachmentId)) {
    return json({ error: "Choose a valid Inbox message attachment." }, 400);
  }

  try {
    const message = await env.DB.prepare(`SELECT attachments_json FROM lark_mail_messages
      WHERE message_id=? AND folder_id='INBOX' AND enquiry_id IS NOT NULL LIMIT 1`).bind(messageId)
      .first<{ attachments_json: string }>();
    if (!message) return json({ error: "The attachment must belong to an Inbox message already matched to a CRM enquiry." }, 404);
    let attachments: Array<{ id?: string; filename?: string; attachment_type?: number; is_inline?: boolean }>;
    try { attachments = JSON.parse(message.attachments_json) as Array<{ id?: string; filename?: string; attachment_type?: number; is_inline?: boolean }>; }
    catch { return json({ error: "The synced attachment metadata is unavailable. Sync the Inbox message again." }, 409); }
    const attachment = attachments.find(item => item.id === attachmentId);
    if (!attachment || attachment.is_inline || attachment.attachment_type === 2) return json({ error: "Only a synced, non-inline standard attachment can be downloaded here." }, 404);

    const connection = await env.DB.prepare(`SELECT status, access_token_ciphertext, access_token_iv, refresh_token_ciphertext, refresh_token_iv,
      access_token_expires_at, refresh_token_expires_at, granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1`)
      .first<{ status: string; access_token_ciphertext: string; access_token_iv: string; refresh_token_ciphertext: string; refresh_token_iv: string;
        access_token_expires_at: string; refresh_token_expires_at: string | null; granted_scopes: string }>();
    if (!connection || connection.status !== "connected") return json({ error: "Connect the approved Lark mailbox first." }, 409);
    if (!connection.granted_scopes.split(/\s+/).includes(READ_SCOPE)) return json({ error: "The approved Lark mailbox is missing message-read permission." }, 409);
    const token = await getAccessToken(env, connection);
    const endpoint = new URL(`https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages/${encodeURIComponent(messageId)}/attachments/download_url`);
    endpoint.searchParams.append("attachment_ids", attachmentId);
    const response = await fetch(endpoint, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
    const payload = await response.json() as { code?: number; data?: { download_urls?: Array<{ attachment_id?: string; download_url?: string }>; failed_ids?: string[] } };
    if (!response.ok || payload.code !== 0) {
      console.error("Lark attachment URL request failed", String(payload.code ?? response.status).slice(0, 32));
      return json({ error: "Lark could not prepare this attachment download." }, 502);
    }
    const item = payload.data?.download_urls?.find(candidate => candidate.attachment_id === attachmentId && typeof candidate.download_url === "string");
    const downloadUrl = item?.download_url ? validDownloadUrl(item.download_url) : null;
    if (!downloadUrl) return json({ error: "Lark did not return a valid secure attachment URL." }, 502);
    return new Response(null, { status: 302, headers: {
      location: downloadUrl.toString(), "cache-control": "private, no-store", "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "attachment_failed";
    console.error("Lark attachment download URL failed", /^[a-z0-9_-]{1,48}$/i.test(code) ? code : "attachment_failed");
    if (code === "refresh_expired" || code === "refresh_failed" || code === "read_scope_missing") return json({ error: "Lark Mail authorization needs reconnecting. No attachment was downloaded." }, 409);
    return json({ error: "The attachment download could not be prepared." }, 502);
  }
};



const MAX_IMPORT_BYTES = 1_800_000;
type InboundImportMessage = {
  attachments_json: string; enquiry_id: string; opportunity_id: string; bill_storage_consent: number;
  customer_progress: string; consent_details_json: string | null;
};

async function boundedAttachmentBytes(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_IMPORT_BYTES) throw new Error("attachment_too_large");
  if (!response.body) throw new Error("attachment_body_missing");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_IMPORT_BYTES) {
      await reader.cancel();
      throw new Error("attachment_too_large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!HOSTS.has(url.hostname.toLowerCase()) || !(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  if (request.headers.get("origin") !== url.origin) return json({ error: "Same-origin request required." }, 403);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return json({ error: "Invalid request." }, 415);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 1024) return json({ error: "Request is too large." }, 413);
  let input: { message_id?: unknown; attachment_id?: unknown };
  try { input = JSON.parse(raw) as typeof input; } catch { return json({ error: "Invalid request." }, 400); }
  const messageId = typeof input.message_id === "string" ? input.message_id.trim() : "";
  const attachmentId = typeof input.attachment_id === "string" ? input.attachment_id.trim() : "";
  if (!messageId || messageId.length > 200 || /[\r\n]/.test(messageId) || !/^[A-Za-z0-9._:-]{1,160}$/.test(attachmentId)) {
    return json({ error: "Choose a valid Inbox message attachment." }, 400);
  }

  try {
    const message = await env.DB.prepare("SELECT m.attachments_json, m.enquiry_id, e.opportunity_id, e.bill_storage_consent, e.customer_progress, (SELECT details_json FROM activity_events a WHERE a.enquiry_id=e.id AND a.event_type='customer_bill_documents_received' ORDER BY a.occurred_at DESC LIMIT 1) AS consent_details_json FROM lark_mail_messages m JOIN enquiries e ON e.id=m.enquiry_id WHERE m.message_id=? AND m.folder_id='INBOX' AND m.enquiry_id IS NOT NULL LIMIT 1")
      .bind(messageId).first<InboundImportMessage>();
    if (!message) return json({ error: "The attachment must belong to an Inbox message already matched to a CRM enquiry." }, 404);
    if (message.bill_storage_consent !== 1 || !hasBillStorageConsent(message.consent_details_json)) {
      return json({ error: "This enquiry has no recorded bill-storage consent. Ask the customer to use the secure bill-upload page before saving this attachment to CRM." }, 409);
    }
    let attachments: Array<{ id?: string; filename?: string; attachment_type?: number; is_inline?: boolean }>;
    try { attachments = JSON.parse(message.attachments_json) as typeof attachments; }
    catch { return json({ error: "The synced attachment metadata is unavailable. Sync the Inbox message again." }, 409); }
    const attachment = attachments.find(item => item.id === attachmentId);
    if (!attachment || attachment.is_inline || attachment.attachment_type === 2) return json({ error: "Only a synced, non-inline standard attachment can be imported." }, 404);

    const connection = await env.DB.prepare("SELECT status, access_token_ciphertext, access_token_iv, refresh_token_ciphertext, refresh_token_iv, access_token_expires_at, refresh_token_expires_at, granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1")
      .first<{ status: string; access_token_ciphertext: string; access_token_iv: string; refresh_token_ciphertext: string; refresh_token_iv: string;
        access_token_expires_at: string; refresh_token_expires_at: string | null; granted_scopes: string }>();
    if (!connection || connection.status !== "connected") return json({ error: "Connect the approved Lark mailbox first." }, 409);
    if (!connection.granted_scopes.split(/\s+/).includes(READ_SCOPE)) return json({ error: "The approved Lark mailbox is missing message-read permission." }, 409);
    const token = await getAccessToken(env, connection);
    const endpoint = new URL("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages/" + encodeURIComponent(messageId) + "/attachments/download_url");
    endpoint.searchParams.append("attachment_ids", attachmentId);
    const response = await fetch(endpoint, { headers: { authorization: "Bearer " + token, accept: "application/json" } });
    const payload = await response.json() as { code?: number; data?: { download_urls?: Array<{ attachment_id?: string; download_url?: string }> } };
    if (!response.ok || payload.code !== 0) return json({ error: "Lark could not prepare this attachment import." }, 502);
    const item = payload.data?.download_urls?.find(candidate => candidate.attachment_id === attachmentId && typeof candidate.download_url === "string");
    const downloadUrl = item?.download_url ? validDownloadUrl(item.download_url) : null;
    if (!downloadUrl) return json({ error: "Lark did not return a valid secure attachment URL." }, 502);
    const fileResponse = await fetch(downloadUrl, { redirect: "manual" });
    if (!fileResponse.ok || fileResponse.status >= 300) return json({ error: "Lark could not retrieve the attachment file." }, 502);
    const bytes = await boundedAttachmentBytes(fileResponse);
    if (!bytes.length) return json({ error: "The attachment is empty." }, 422);
    const mime = detectBillDocumentMime(bytes);
    if (!mime) return json({ error: "Only PDF, JPEG, PNG or WebP bill pages can be saved to the case." }, 415);
    const filename = cleanInboundAttachmentFilename(attachment.filename);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), value => value.toString(16).padStart(2, "0")).join("");
    const duplicate = await env.DB.prepare("SELECT id FROM bill_documents WHERE enquiry_id=? AND sha256=? LIMIT 1")
      .bind(message.enquiry_id, hash).first<{ id: string }>();
    const occurredAt = new Date().toISOString();
    const documentId = duplicate?.id ?? crypto.randomUUID();
    const imported = !duplicate;
    if (imported) {
      const fileCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM bill_documents WHERE enquiry_id=?")
        .bind(message.enquiry_id).first<{ count: number }>();
      if (Number(fileCount?.count ?? 0) >= 20) return json({ error: "This enquiry has reached the 20-file limit. Review this attachment in Lark or ask the customer to replace an existing file." }, 413);
    }
    const manifest = {
      source: "matched_lark_inbox_attachment", message_id: messageId, attachment_id: attachmentId,
      filename, mime_type: mime, byte_size: bytes.byteLength, sha256: hash,
      duplicate_of_existing_evidence: Boolean(duplicate),
      storage_consent_scope: "store_bill_documents_for_requested_assessment",
      pdf_text_extraction_consent: false,
    };
    const statements: D1PreparedStatement[] = [];
    if (imported) statements.push(env.DB.prepare("INSERT INTO bill_documents (id, enquiry_id, filename, mime_type, byte_size, sha256, file_bytes) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(enquiry_id, sha256) DO NOTHING")
      .bind(documentId, message.enquiry_id, filename, mime, bytes.byteLength, hash, bytes.buffer));
    statements.push(env.DB.prepare("INSERT OR IGNORE INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind("lark-bill-import:" + message.enquiry_id + ":" + messageId + ":" + attachmentId, message.enquiry_id, message.opportunity_id,
        imported ? "owner_inbound_bill_attachment_imported" : "owner_inbound_bill_attachment_duplicate",
        imported ? "Owner added a consented Inbox attachment to case bill evidence" : "Owner matched an Inbox attachment to evidence already on the case",
        JSON.stringify(manifest), occurredAt));
    if (imported && ["bill_needed", "missing_pages"].includes(message.customer_progress)) {
      statements.push(env.DB.prepare("UPDATE enquiries SET customer_progress='bill_received_processing', customer_progress_updated_at=? WHERE id=?")
        .bind(occurredAt, message.enquiry_id));
      statements.push(env.DB.prepare("INSERT OR IGNORE INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, 'customer_progress_updated', 'Owner received bill evidence; awaiting source review', ?, ?)")
        .bind("lark-bill-progress:" + message.enquiry_id + ":" + hash, message.enquiry_id, message.opportunity_id,
          JSON.stringify({ source: "matched_lark_inbox_attachment", from: message.customer_progress, to: "bill_received_processing", trigger: "owner_imported_inbox_evidence", sha256: hash }), occurredAt));
    }
    await env.DB.batch(statements);
    return json({ ok: true, imported, duplicate: Boolean(duplicate), document_id: documentId, mime_type: mime, byte_size: bytes.byteLength }, imported ? 201 : 200);
  } catch (error) {
    const code = error instanceof Error ? error.message : "attachment_import_failed";
    console.error("Lark bill attachment import failed", /^[a-z0-9_-]{1,48}$/i.test(code) ? code : "attachment_import_failed");
    if (code === "refresh_expired" || code === "refresh_failed" || code === "read_scope_missing") return json({ error: "Lark Mail authorization needs reconnecting. No attachment was saved." }, 409);
    if (code === "attachment_too_large") return json({ error: "This attachment is over 1.8 MB. Use the secure upload page or another supported route." }, 413);
    return json({ error: "The Lark attachment could not be added to this case." }, 503);
  }
};
