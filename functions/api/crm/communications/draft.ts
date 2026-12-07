import { withApprovedEmailSignature } from "../../../owner-signature.mjs";
import { requireOwner, type Env } from "../../../_auth";
import { getLarkAccessToken } from "../../../lark-access-token.mjs";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const MAILBOX = "mark@energywithmark.com.au";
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

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (!HOSTS.has(url.hostname.toLowerCase()) || (origin && !HOSTS.has(new URL(origin).hostname.toLowerCase())) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return json({ error: "A JSON request is required." }, 415);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 12_000) return json({ error: "The draft is too large." }, 413);
  try {
    if (!env.LARK_APP_SECRET) return json({ error: "Lark Mail is not configured." }, 503);
    const input = await request.json() as { to?: unknown; subject?: unknown; body?: unknown; purpose?: unknown };
    const to = typeof input.to === "string" ? input.to.trim() : "";
    const subject = typeof input.subject === "string" ? input.subject.trim() : "";
    const body = withApprovedEmailSignature(typeof input.body === "string" ? input.body.trim() : "");
    const purpose = input.purpose;
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to) || to.length > 254) return json({ error: "Enter one valid recipient email address." }, 400);
    if (!subject || subject.length > 180 || /[\r\n]/.test(subject)) return json({ error: "Enter a subject of 1 to 180 characters." }, 400);
    if (!body || body.length > 8_000) return json({ error: "Enter a message of 1 to 8,000 characters." }, 400);
    if (purpose !== "service_response" && purpose !== "marketing") return json({ error: "Choose whether this is a response to an enquiry or a marketing update." }, 400);

    const enquiry = await env.DB.prepare(`SELECT e.id, e.contact_consent, e.contact_preference, e.marketing_consent, p.do_not_contact
      FROM enquiries e JOIN people p ON p.id=e.person_id
      WHERE lower(e.email)=? ORDER BY e.created_at DESC LIMIT 1`).bind(to.toLowerCase())
      .first<{ id: string; contact_consent: number; contact_preference: string; marketing_consent: number; do_not_contact: number }>();
    if (!enquiry) return json({ error: "A draft can only be saved for an email address linked to a CRM enquiry." }, 409);
    if (Number(enquiry.do_not_contact) === 1) return json({ error: "This CRM contact is marked do not contact. No draft was saved." }, 403);
    if (Number(enquiry.contact_consent) !== 1 || enquiry.contact_preference !== "email") {
      return json({ error: "This enquiry does not have permission for email contact. No draft was saved." }, 403);
    }
    if (purpose === "marketing" && Number(enquiry.marketing_consent) !== 1) {
      return json({ error: "This CRM contact has not opted in to marketing email. No draft was saved." }, 403);
    }

    const validTokenResponse = await env.DB.prepare(`SELECT status, access_token_ciphertext, access_token_iv,
      refresh_token_ciphertext, refresh_token_iv, access_token_expires_at, refresh_token_expires_at, granted_scopes
      FROM lark_mail_connection WHERE id=1 LIMIT 1`).first<{
        status: string; access_token_ciphertext: string; access_token_iv: string;
        refresh_token_ciphertext: string; refresh_token_iv: string;
        access_token_expires_at: string; refresh_token_expires_at: string | null; granted_scopes: string;
      }>();
    if (!validTokenResponse || validTokenResponse.status !== "connected") return json({ error: "Connect the approved Lark mailbox first." }, 409);

    const accessToken = await getLarkAccessToken(env.DB, env.LARK_APP_SECRET, undefined, { requiredScopes: ["mail:user_mailbox.message:send"] });

    const encoder = new TextEncoder();
    const subjectEncoded = `=?UTF-8?B?${base64(encoder.encode(subject))}?=`;
    const normalizedBody = body.replace(/\r\n?/g, "\n");
    const encodedBody = base64(encoder.encode(normalizedBody)).match(/.{1,76}/g)?.join("\n") ?? "";
    const eml = [
      `From: Energy With Mark <${MAILBOX}>`,
      `To: ${to}`,
      `Subject: ${subjectEncoded}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      encodedBody,
      "",
    ].join("\n");
    const response = await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=utf-8", accept: "application/json" },
      body: JSON.stringify({ raw: base64url(encoder.encode(eml)) }),
    });
    const payload = await response.json() as { code?: number; msg?: string; data?: { draft?: { id?: string; draft_id?: string }; draft_id?: string } };
    if (!response.ok || payload.code !== 0) {
      const code = String(payload.code ?? response.status).replace(/[^0-9a-z_-]/gi, "").slice(0, 32);
      console.error("Lark draft create failed", code);
      return json({ error: "Lark could not save the draft. Check the mailbox connection and try again.", code }, 502);
    }
    const draftId = payload.data?.draft?.id ?? payload.data?.draft?.draft_id ?? payload.data?.draft_id;
    if (!draftId) return json({ error: "Lark accepted the draft but did not return its identifier." }, 502);
    return json({ draft_id: draftId, recipient: to, enquiry_id: enquiry.id, purpose, sent: false });
  } catch (error) {
    console.error("Lark draft request failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "The draft could not be saved." }, 502);
  }
};

