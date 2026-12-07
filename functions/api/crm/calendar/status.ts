import {resolveCalendarSettings,CALENDAR_CALLBACK_URL} from "../../../calendar-env.mjs";
import { recordedCalendarHealth } from "../../../integration-connection-health.mjs";
import { requireOwner, type Env } from "../../../_auth";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (new URL(request.url).hostname.toLowerCase() !== "energywithmark.com.au" ||
      !(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);

  const {settings, configured, present, missing, source}=resolveCalendarSettings(env);
  const setup={configured,fields_present:present,missing_names:missing,source_names:source,
    callback_url:CALENDAR_CALLBACK_URL,approved_account:settings.allowed_email||null};
  if (!configured) return json({
    ...setup, connected:false,status:"not_configured",provider_verified_now:false,
    readiness_reason:"Calendar configuration is missing.",consultation_booking_enabled:false
  });

  try {
    const table=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='google_calendar_connection'").first();
    if (!table) return json({...setup,connected:false,status:"not_connected",provider_verified_now:false,
      readiness_reason:"Google Calendar needs one-time sign-in.",consultation_booking_enabled:false});
    const row = await env.DB.prepare(`SELECT provider_email, scopes, status, connected_at, last_error_code
      FROM google_calendar_connection WHERE id=1 LIMIT 1`).first();
    const health = recordedCalendarHealth(row, {
      client_id:settings.client_id,client_secret:settings.client_secret,
      token_key:settings.token_key,allowed_email:settings.allowed_email
    });
    return json({
      ...setup,
      connected: health.ready_for_availability_attempt,
      email: row?.provider_email ?? null,
      consultation_booking_enabled: health.ready_for_booking_attempt,
      connected_at: row?.connected_at ?? null,
      status: row?.status ?? "not_connected",
      error_code: row?.last_error_code ?? null,
      provider_verified_now: false,
      readiness_reason: health.reason,
    });
  } catch {
    return json({ error: "Calendar connection status is unavailable." }, 503);
  }
};

