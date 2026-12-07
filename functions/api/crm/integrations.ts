import {resolveCalendarSettings} from "../../calendar-env.mjs";
import { connectionScopes, recordedLarkHealth, recordedCalendarHealth } from "../../integration-connection-health.mjs";
import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";

type CalendarConnection = {
  provider_email: string | null;
  scopes: string | null;
  status: string | null;
  connected_at: string | null;
  last_error_code: string | null;
};
type MailConnection = {
  status: string | null;
  granted_scopes: string | null;
  connected_at: string | null;
  access_token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  last_synced_at: string | null;
  last_error_code: string | null;
};

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});
const statusName = (value: string | null | undefined) => {
  const safe = String(value ?? "").trim().toLowerCase();
  return ["connected", "not_connected", "reauthorization_required", "expired", "error"].includes(safe) ? safe : "unknown";
};
const errorCode = (value: string | null | undefined) => {
  const safe = String(value ?? "").trim().toLowerCase();
  return /^[a-z0-9_-]{1,40}$/.test(safe) ? safe : safe ? "other" : null;
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!isOwnerApplicationHost(url.hostname) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }

  const [calendarResult, mailResult] = await Promise.allSettled([
    env.DB.prepare("SELECT provider_email,scopes,status,connected_at,last_error_code FROM google_calendar_connection WHERE id=1 LIMIT 1")
      .first<CalendarConnection>(),
    env.DB.prepare("SELECT status,granted_scopes,connected_at,access_token_expires_at,refresh_token_expires_at,last_synced_at,last_error_code FROM lark_mail_connection WHERE id=1 LIMIT 1")
      .first<MailConnection>(),
  ]);
  const calendar = calendarResult.status === "fulfilled" ? calendarResult.value : null;
  const mail = mailResult.status === "fulfilled" ? mailResult.value : null;
  const now = new Date().toISOString();
  const lark = recordedLarkHealth(mail, Boolean(env.LARK_APP_SECRET));
  const {settings: calendarSettings}=resolveCalendarSettings(env);
  const calendarHealth = recordedCalendarHealth(calendar, calendarSettings);
  const integrations = [
    {
      id: "lark-mail",
      name: "Customer email and mailbox",
      status_label: mailResult.status !== "fulfilled" ? "Status unavailable" : lark.connected ? "Connected on record (provider check pending)" : statusName(mail?.status).replaceAll("_", " "),
      account: null,
      permissions: mail ? `Recorded Lark permissions: ${connectionScopes(mail.granted_scopes).join(", ") || "not recorded"}. Inbox attempt: ${lark.ready_for_inbox_attempt ? "eligible" : "blocked"}; message-send attempt: ${lark.ready_for_send_attempt ? "eligible" : "blocked"}. No actual send verified.` : "No current mailbox connection record could be read.",
      trigger: mail?.last_synced_at ? `Latest recorded successful sync: ${mail.last_synced_at}.` : "No successful mailbox sync time is recorded. A connection alone does not confirm syncing.",
      health: mailResult.status !== "fulfilled" ? "Database evidence unavailable." : lark.reason + (lark.sync_over_48_hours ? " Last successful sync is older than 48 hours." : "") + (mail?.last_error_code ? " A provider connection error is also recorded." : ""),
      cost: "No usage or billing headroom is checked by this view.",
      fallback: "Review the mailbox in the connected service and record customer events in the CRM.",
      last_checked_at: now,
      error_code: errorCode(mail?.last_error_code),
    },
    {
      id: "google-calendar",
      name: "Google Calendar",
      status_label: calendarResult.status !== "fulfilled" ? "Status unavailable" : calendarHealth.connected ? "Connected on record (provider check pending)" : statusName(calendar?.status).replaceAll("_", " "),
      account: calendar?.provider_email ?? null,
      permissions: calendar ? `Recorded Calendar permissions: ${connectionScopes(calendar.scopes).join(", ") || "not recorded"}. Free/busy attempt: ${calendarHealth.ready_for_availability_attempt ? "eligible" : "blocked"}; consultation booking attempt: ${calendarHealth.ready_for_booking_attempt ? "eligible" : "blocked"}. Event details remain private.` : "No current calendar connection record could be read.",
      trigger: calendarHealth.ready_for_availability_attempt ? "Current provider free/busy response is not checked by this register. Customer-confirmed bookings require an independently successful provider operation." : "Recorded settings or permissions are not ready for a provider availability check.",
      health: calendarResult.status !== "fulfilled" ? "Database evidence unavailable." : calendarHealth.reason + (calendar?.last_error_code ? " A provider connection error is also recorded." : ""),
      cost: "No usage or billing headroom is checked by this view.",
      fallback: "Agree a time with the customer and add the confirmed appointment directly to the owner calendar.",
      last_checked_at: now,
      error_code: errorCode(calendar?.last_error_code),
    },
    {
      id: "cloudflare-ai",
      name: "Bill document conversion",
      status_label: env.AI ? "Available for owner-started use" : "Not configured",
      account: null,
      permissions: "Only selected files with recorded customer text-conversion consent are eligible; the owner starts conversion and reviews the result.",
      trigger: "No automatic bill extraction is claimed by this register.",
      cost: "AI quota and current free allowance are not read here; no paid usage is assumed or authorised.",
      fallback: "Review the original bill manually and keep extracted values marked unverified until checked.",
      last_checked_at: now,
      error_code: null,
    },
    {
      id: "chatgpt-assessment",
      name: "ChatGPT assessment drafting",
      status_label: "Owner-launched handoff",
      account: null,
      permissions: "For a requested assessment, the ordinary owner-checked ChatGPT handoff can use only privacy-minimised energy figures without a separate public checkbox or invented opt-in. A customer’s explicitly recorded refusal or withdrawal blocks handoff. Identity, inactive-case and do-not-contact safeguards still apply; no original bill files or customer identifiers are included.",
      trigger: "The owner downloads the brief and manually returns the ChatGPT-authored PDF and manifest. An unattended round trip is not established.",
      cost: "No paid API or additional service is configured or assumed.",
      fallback: "Use the secure owner-reviewed brief and return workflow; do not send a draft without approval.",
      last_checked_at: now,
      error_code: null,
    },
    {
      id: "drive-opensolar",
      name: "Class A proposal and file handover",
      status_label: "Owner-operated",
      account: null,
      permissions: "Class A retains proposal, design, pricing, customer acceptance and payment authority; this CRM does not claim direct OpenSolar or Drive write access.",
      trigger: "Verified provider evidence is recorded by the owner in the customer timeline.",
      cost: "No additional connector or service cost is assumed.",
      fallback: "Complete proposal work in Class A/OpenSolar and file the approved handover in the private customer folder.",
      last_checked_at: now,
      error_code: null,
    },
    {
      id: "social-publishing",
      name: "Social publishing",
      status_label: "Provider status not verified",
      account: null,
      permissions: "Drafts and approvals remain separate from provider confirmation; no account token is exposed here.",
      trigger: "A post is not counted as published until its provider receipt is checked.",
      cost: "No current quota or billing readback is available from this view.",
      fallback: "Download the exact owner-approved batch, schedule manually using an available authorised provider or native platform, and record its genuine receipt. Owner-reported receipts remain unverified until independent readback.",
      last_checked_at: now,
      error_code: null,
    },
    {
      id: "hosting-source",
      name: "Website, hosting and source control",
      status_label: "Managed outside the customer workspace",
      account: null,
      permissions: "The CRM has no deployment credential and cannot run production changes.",
      trigger: "A source commit or Preview build alone does not establish a Production release.",
      cost: "Hosting plan and usage headroom are not read from this owner view.",
      fallback: "Use the verified deployment process and record the deployed revision and health readback.",
      last_checked_at: now,
      error_code: null,
    },
  ];
  return json({ checked_at: now, integrations });
};
