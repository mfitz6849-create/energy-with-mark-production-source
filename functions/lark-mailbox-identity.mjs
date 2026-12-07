export const AUTHORIZED_LARK_MAILBOX = "mark@energywithmark.com.au";

function safeStatus(response) {
  const status = Number(response?.status);
  return Number.isInteger(status) && status >= 100 && status <= 599 ? String(status) : "0";
}

function safeProviderCode(payload) {
  const value = payload?.code;
  if (value === undefined || value === null) return "";
  const code = String(value).trim();
  return /^\d{1,10}$/.test(code) ? code : "";
}

export async function verifyLarkMailboxIdentity(accessToken, request = fetch) {
  if (typeof accessToken !== "string" || !accessToken.trim()) {
    throw new Error("lark_mailbox_profile_missing_token");
  }

  let response;
  try {
    response = await request("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/profile", {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
    });
  } catch {
    throw new Error("lark_mailbox_profile_network_error");
  }

  const status = safeStatus(response);
  let raw;
  try {
    raw = await response.text();
  } catch {
    throw new Error(`lark_mailbox_profile_body_read_http_${status}`);
  }

  let payload;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error(`lark_mailbox_profile_non_json_http_${status}`);
  }

  if (!response.ok || Number(payload?.code) !== 0) {
    const providerCode = safeProviderCode(payload);
    throw new Error(`lark_mailbox_profile_http_${status}${providerCode ? `_${providerCode}` : ""}`);
  }

  const actual = String(payload?.data?.primary_email_address ?? "").trim().toLowerCase();
  if (!actual) throw new Error("lark_mailbox_profile_email_missing");
  if (actual !== AUTHORIZED_LARK_MAILBOX) throw new Error("lark_mailbox_identity_mismatch");
  return actual;
}
