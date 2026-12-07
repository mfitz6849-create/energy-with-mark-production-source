import { withApprovedEmailSignature } from "../../../owner-signature.mjs";
import { requireOwner, type Env } from "../../../_auth";
import { getLarkAccessToken } from "../../../lark-access-token.mjs";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const MAILBOX = "mark@energywithmark.com.au";
const SEND_SCOPE = "mail:user_mailbox.message:send";
const MAX_ASSESSMENT_PDF_BYTES = 1_800_000;
const MAX_REQUEST_BYTES = 2_500_000;
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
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
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_REQUEST_BYTES) return json({ error: "The message and attachment are too large." }, 413);

  let requestId = "";
  let attemptStarted = false;
  try {
    if (!env.LARK_APP_SECRET) return json({ error: "Lark Mail is not configured." }, 503);
    const rawInput = await request.text();
    if (new TextEncoder().encode(rawInput).byteLength > MAX_REQUEST_BYTES) return json({ error: "The message and attachment are too large." }, 413);
    let input: { request_id?: unknown; confirmed?: unknown; to?: unknown; subject?: unknown; body?: unknown; purpose?: unknown; assessment_approved?: unknown; attachment?: { filename?: unknown; mime_type?: unknown; content_base64?: unknown } | null };
    try { input = JSON.parse(rawInput) as typeof input; } catch { return json({ error: "The send request is not valid JSON." }, 400); }
    requestId = typeof input.request_id === "string" ? input.request_id : "";
    const to = typeof input.to === "string" ? input.to.trim() : "";
    const subject = typeof input.subject === "string" ? input.subject.trim() : "";
    const body = withApprovedEmailSignature(typeof input.body === "string" ? input.body.trim() : "");
    const purpose = input.purpose;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return json({ error: "A unique send approval ID is required." }, 400);
    if (input.confirmed !== true) return json({ error: "The exact message must be explicitly approved before sending." }, 400);
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to) || to.length > 254) return json({ error: "Enter one valid recipient email address." }, 400);
    if (!subject || subject.length > 180 || /[\r\n]/.test(subject)) return json({ error: "Enter a subject of 1 to 180 characters." }, 400);
    if (!body || body.length > 8_000) return json({ error: "Enter a message of 1 to 8,000 characters." }, 400);
    if (purpose !== "service_response" && purpose !== "marketing") return json({ error: "Choose whether this is a response to an enquiry or a marketing update." }, 400);

    let report: { filename: string; bytes: Uint8Array<ArrayBuffer>; sha256: string } | null = null;
    if (input.attachment !== undefined && input.attachment !== null) {
      const filename = typeof input.attachment.filename === "string" ? input.attachment.filename.trim() : "";
      const mimeType = typeof input.attachment.mime_type === "string" ? input.attachment.mime_type.toLowerCase() : "";
      const contentBase64 = typeof input.attachment.content_base64 === "string" ? input.attachment.content_base64 : "";
      if (purpose !== "service_response" || input.assessment_approved !== true) return json({ error: "An assessment report can only be sent after explicit owner approval as a service response." }, 403);
      if (mimeType !== "application/pdf" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}[.]pdf$/i.test(filename)) return json({ error: "Attach one PDF using a simple file name." }, 400);
      if (!contentBase64 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(contentBase64) || contentBase64.length > Math.ceil(MAX_ASSESSMENT_PDF_BYTES / 3) * 4) return json({ error: "The assessment PDF encoding or size is invalid." }, 413);
      let bytes: Uint8Array<ArrayBuffer>;
      try { bytes = decode(contentBase64); } catch { return json({ error: "The assessment PDF could not be decoded." }, 400); }
      if (!bytes.length || bytes.length > MAX_ASSESSMENT_PDF_BYTES || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return json({ error: "The attachment must be a valid PDF no larger than 1.8 MB." }, 400);
      if (!/(?:no purchase obligation|no obligation to proceed|does not create (?:a )?purchase obligation)/i.test(body)) return json({ error: "The assessment cover must clearly state that there is no purchase obligation." }, 400);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
      report = { filename, bytes, sha256 };
    } else if (input.assessment_approved === true) {
      return json({ error: "Choose the exact approved PDF before confirming assessment delivery." }, 400);
    }

    const enquiry = await env.DB.prepare(`SELECT e.id, e.opportunity_id, e.contact_consent, e.contact_preference, e.marketing_consent, p.do_not_contact
      FROM enquiries e JOIN people p ON p.id=e.person_id
      WHERE lower(e.email)=? ORDER BY e.created_at DESC LIMIT 1`).bind(to.toLowerCase())
      .first<{ id: string; opportunity_id: string; contact_consent: number; contact_preference: string; marketing_consent: number; do_not_contact: number }>();
    if (!enquiry) return json({ error: "A message can only be sent to an email address linked to a CRM enquiry." }, 409);
    if (Number(enquiry.do_not_contact) === 1) return json({ error: "This CRM contact is marked do not contact. Nothing was sent." }, 403);
    if (Number(enquiry.contact_consent) !== 1 || enquiry.contact_preference !== "email") return json({ error: "This enquiry does not have permission for email contact. Nothing was sent." }, 403);
    if (purpose === "marketing" && Number(enquiry.marketing_consent) !== 1) return json({ error: "This CRM contact has not opted in to marketing email. Nothing was sent." }, 403);

    const connection = await env.DB.prepare(`SELECT status, access_token_ciphertext, access_token_iv, refresh_token_ciphertext,
      refresh_token_iv, access_token_expires_at, refresh_token_expires_at, granted_scopes
      FROM lark_mail_connection WHERE id=1 LIMIT 1`).first<{
        status: string; access_token_ciphertext: string; access_token_iv: string;
        refresh_token_ciphertext: string; refresh_token_iv: string; access_token_expires_at: string;
        refresh_token_expires_at: string | null; granted_scopes: string;
      }>();
    if (!connection || connection.status !== "connected") return json({ error: "Connect the approved Lark mailbox first." }, 409);
    if (!connection.granted_scopes.split(/\s+/).includes(SEND_SCOPE)) return json({ error: "The approved Lark mailbox is missing the send-email permission. Reconnect after the owner approves that scope." }, 409);

    if (report) {
      const fingerprint = JSON.stringify({ enquiry_id: enquiry.id, to: to.toLowerCase(), purpose, subject, body, report_sha256: report.sha256, report_filename: report.filename });
      const approvalDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprint));
      const approvalSha256 = Array.from(new Uint8Array(approvalDigest), value => value.toString(16).padStart(2, "0")).join("");
      const encoder = new TextEncoder();
      const subjectEncoded = `=?UTF-8?B?${base64(encoder.encode(subject))}?=`;
      const encodedBody = base64(encoder.encode(body.replace(/\r\n?/g, "\n"))).match(/.{1,76}/g)?.join("\r\n") ?? "";
      const boundary = `ewm-${crypto.randomUUID().replace(/-/g, "")}`;
      const eml = [
        `From: Energy With Mark <${MAILBOX}>`, `To: ${to}`, `Subject: ${subjectEncoded}`, "MIME-Version: 1.0",
        `Content-Type: multipart/mixed; boundary="${boundary}"`, "",
        `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", encodedBody, "",
        `--${boundary}`, `Content-Type: application/pdf; name="${report.filename}"`, "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${report.filename}"`, "", base64(report.bytes).match(/.{1,76}/g)?.join("\r\n") ?? "", "",
        `--${boundary}--`, "",
      ].join("\r\n");
      const emlDigest = await crypto.subtle.digest("SHA-256", encoder.encode(eml));
      const emlSha256 = Array.from(new Uint8Array(emlDigest), value => value.toString(16).padStart(2, "0")).join("");
      const approvedAt = new Date();
      const notBefore = new Date(approvedAt.getTime() + 20 * 60_000).toISOString();
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS assessment_delivery_queue (
        request_id TEXT PRIMARY KEY, enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
        opportunity_id TEXT NOT NULL REFERENCES opportunities(id), recipient_email TEXT NOT NULL,
        subject TEXT NOT NULL, report_filename TEXT NOT NULL, report_sha256 TEXT NOT NULL,
        approval_sha256 TEXT NOT NULL, eml_sha256 TEXT NOT NULL, eml_ciphertext TEXT, eml_iv TEXT,
        status TEXT NOT NULL CHECK (status IN ('queued','sending','accepted_by_lark','sent_confirmed','uncertain','held','cancelled')),
        approved_at TEXT NOT NULL, not_before TEXT NOT NULL, provider_draft_id TEXT, provider_message_id TEXT,
        error_code TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).run();
      const existingQueue = await env.DB.prepare(`SELECT request_id, status, approval_sha256, not_before FROM assessment_delivery_queue WHERE request_id=? LIMIT 1`)
        .bind(requestId).first<{ request_id: string; status: string; approval_sha256: string; not_before: string }>();
      if (existingQueue) {
        if (existingQueue.approval_sha256 !== approvalSha256) return json({ error: "This approval ID was already used for different report or message content." }, 409);
        if (existingQueue.status === "queued") return json({ queued: true, already_queued: true, request_id: requestId, not_before: existingQueue.not_before });
        return json({ error: "This assessment approval is already recorded and will not be resubmitted. Review its status before taking further action." }, 409);
      }
      const secret = env.LARK_APP_SECRET;
      const keyBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ewm-lark-user-token-v1:${secret}`));
      const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(eml));
      const toBase64 = (bytes: Uint8Array) => {
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        return btoa(binary);
      };
      const insert = await env.DB.prepare(`INSERT OR IGNORE INTO assessment_delivery_queue
        (request_id, enquiry_id, opportunity_id, recipient_email, subject, report_filename, report_sha256,
         approval_sha256, eml_sha256, eml_ciphertext, eml_iv, status, approved_at, not_before)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`)
        .bind(requestId, enquiry.id, enquiry.opportunity_id, to.toLowerCase(), subject, report.filename, report.sha256,
          approvalSha256, emlSha256, toBase64(new Uint8Array(encrypted)), toBase64(iv), approvedAt.toISOString(), notBefore).run();
      if (Number(insert.meta?.changes ?? 0) !== 1) return json({ error: "This approval could not be queued safely. Review the CRM before trying again." }, 409);
      return json({ queued: true, request_id: requestId, recipient: to.toLowerCase(), enquiry_id: enquiry.id, report_filename: report.filename,
        report_sha256: report.sha256, approved_at: approvedAt.toISOString(), not_before: notBefore, delivery_status: "scheduled_for_owner_approved_delivery" }, 202);
    }


    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lark_mail_send_attempts (
      request_id TEXT PRIMARY KEY,
      enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
      recipient_email TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('service_response','marketing')),
      subject TEXT NOT NULL,
      body_sha256 TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sending','sent','uncertain')),
      provider_draft_id TEXT,
      provider_message_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS assessment_delivery_receipts (
      request_id TEXT PRIMARY KEY,
      provider_message_id TEXT UNIQUE,
      enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      report_filename TEXT NOT NULL,
      report_sha256 TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('accepted_by_lark','sent_confirmed')),
      sent_at TEXT NOT NULL,
      confirmed_at TEXT
    )`).run();
    const fingerprint = JSON.stringify({ enquiry_id: enquiry.id, to: to.toLowerCase(), purpose, subject, body, report_sha256: report?.sha256 ?? null, report_filename: report?.filename ?? null });
    const bodyHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprint));
    const bodySha256 = Array.from(new Uint8Array(bodyHash), value => value.toString(16).padStart(2, "0")).join("");
    const existing = await env.DB.prepare(`SELECT request_id, status, provider_message_id, body_sha256
      FROM lark_mail_send_attempts WHERE request_id=? LIMIT 1`).bind(requestId)
      .first<{ request_id: string; status: string; provider_message_id: string | null; body_sha256: string }>();
    if (existing) {
      if (existing.body_sha256 !== bodySha256) return json({ error: "This approval ID was already used for different content. Review the message and start a new approval." }, 409);
      if (existing.status === "sent") return json({ already_sent: true, provider_message_id: existing.provider_message_id, sent: true });
      return json({ error: "This send attempt is already recorded. Check Lark Sent before taking any further action; do not retry automatically." }, 409);
    }

    const secret = env.LARK_APP_SECRET;
    const accessToken = await getLarkAccessToken(env.DB, secret, undefined, { requiredScopes: [SEND_SCOPE] });

    const encoder = new TextEncoder();
    const subjectEncoded = `=?UTF-8?B?${base64(encoder.encode(subject))}?=`;
    const encodedBody = base64(encoder.encode(body.replace(/\r\n?/g, "\n"))).match(/.{1,76}/g)?.join("\n") ?? "";
    const boundary = `ewm-${crypto.randomUUID().replace(/-/g, "")}`;
    const eml = report
      ? [
          `From: Energy With Mark <${MAILBOX}>`, `To: ${to}`, `Subject: ${subjectEncoded}`, "MIME-Version: 1.0",
          `Content-Type: multipart/mixed; boundary="${boundary}"`, "",
          `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", encodedBody, "",
          `--${boundary}`, `Content-Type: application/pdf; name="${report.filename}"`, "Content-Transfer-Encoding: base64",
          `Content-Disposition: attachment; filename="${report.filename}"`, "",
          base64(report.bytes).match(/.{1,76}/g)?.join("\n") ?? "", "", `--${boundary}--`, "",
        ].join("\n")
      : [
          `From: Energy With Mark <${MAILBOX}>`, `To: ${to}`, `Subject: ${subjectEncoded}`,
          "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", encodedBody, "",
        ].join("\n");
    const attempt = await env.DB.prepare(`INSERT OR IGNORE INTO lark_mail_send_attempts
      (request_id, enquiry_id, recipient_email, purpose, subject, body_sha256, status)
      VALUES (?, ?, ?, ?, ?, ?, 'sending')`)
      .bind(requestId, enquiry.id, to.toLowerCase(), purpose, subject, bodySha256).run();
    if (Number(attempt.meta?.changes ?? 0) !== 1) return json({ error: "This send approval is already in progress or recorded. Check Lark Sent before taking any further action." }, 409);
    attemptStarted = true;
    const draftResponse = await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts", {
      method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=utf-8", accept: "application/json" },
      body: JSON.stringify({ raw: base64url(encoder.encode(eml)) }),
    });
    const draftPayload = await draftResponse.json() as { code?: number; data?: { draft?: { id?: string; draft_id?: string }; draft_id?: string } };
    const draftId = draftPayload.data?.draft?.id ?? draftPayload.data?.draft?.draft_id ?? draftPayload.data?.draft_id;
    if (!draftResponse.ok || draftPayload.code !== 0 || !draftId) throw new Error("Lark did not confirm the send draft.");
    await env.DB.prepare("UPDATE lark_mail_send_attempts SET provider_draft_id=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?").bind(draftId, requestId).run();

    const sendResponse = await fetch(`https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts/${encodeURIComponent(draftId)}/send`, {
      method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=utf-8", accept: "application/json" },
    });
    const sendPayload = await sendResponse.json() as { code?: number; data?: { message_id?: string; thread_id?: string } };
    const messageId = sendPayload.data?.message_id;
    if (!sendResponse.ok || sendPayload.code !== 0 || !messageId) throw new Error("Lark did not confirm the message send.");

    const statements = [
      env.DB.prepare(`UPDATE lark_mail_send_attempts SET status='sent', provider_message_id=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?`)
        .bind(messageId, requestId),
      env.DB.prepare(`INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
        VALUES (?, ?, ?, 'email_sent', ?, ?, CURRENT_TIMESTAMP)`)
        .bind(crypto.randomUUID(), enquiry.id, enquiry.opportunity_id, `Email sent to ${to.toLowerCase()}`, JSON.stringify({ purpose, provider_message_id: messageId, report_filename: report?.filename ?? null, report_sha256: report?.sha256 ?? null })),
    ];
    if (report) statements.push(env.DB.prepare(`INSERT INTO assessment_delivery_receipts
      (request_id, provider_message_id, enquiry_id, opportunity_id, recipient_email, subject, report_filename, report_sha256, status, sent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'accepted_by_lark', ?)`)
      .bind(requestId, messageId, enquiry.id, enquiry.opportunity_id, to.toLowerCase(), subject, report.filename, report.sha256, new Date().toISOString()));
    await env.DB.batch(statements);
    return json({ sent: true, provider_message_id: messageId, recipient: to.toLowerCase(), enquiry_id: enquiry.id, purpose, delivery_status: "accepted_by_lark", assessment_attached: Boolean(report), report_filename: report?.filename ?? null, report_sha256: report?.sha256 ?? null });
  } catch (error) {
    if (attemptStarted && requestId) {
      try { await env.DB.prepare("UPDATE lark_mail_send_attempts SET status='uncertain', updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'").bind(requestId).run(); } catch { /* preserve no-retry semantics even if D1 is unavailable */ }
      console.error("Lark send outcome requires reconciliation", requestId);
      return json({ error: "The send outcome is uncertain. Check Lark Sent before taking any further action; the system will not retry this approval automatically." }, 502);
    }
    console.error("Lark send request failed before send approval was recorded", error instanceof Error ? error.message : "unknown");
    return json({ error: "The email was not sent. Correct the issue and review the message again." }, 502);
  }
};

