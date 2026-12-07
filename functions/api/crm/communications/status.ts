import { recordedLarkHealth } from "../../../integration-connection-health.mjs";
import { requireOwner, type Env } from "../../../_auth";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!HOSTS.has(new URL(request.url).hostname.toLowerCase()) || !(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  try {
    const row = await env.DB.prepare("SELECT status, granted_scopes, connected_at, access_token_expires_at, refresh_token_expires_at, last_synced_at, last_error_code FROM lark_mail_connection WHERE id = 1 LIMIT 1").first<{
      status: string; granted_scopes: string; connected_at: string; access_token_expires_at: string; refresh_token_expires_at: string | null; last_synced_at: string | null; last_error_code: string | null;
    }>();
    const health = recordedLarkHealth(row, Boolean(env.LARK_APP_SECRET));
    return json({
      mailbox: "mark@energywithmark.com.au",
      configured: Boolean(env.LARK_APP_SECRET),
      status: row?.status ?? "not_connected",
      connected_at: row?.connected_at ?? null,
      access_token_expires_at: row?.access_token_expires_at ?? null,
      granted_scopes: row?.granted_scopes ?? "",
      last_synced_at: row?.last_synced_at ?? null,
      last_error_code: row?.last_error_code ?? null,
      inbox_sync_enabled: health.ready_for_inbox_attempt,
      message_send_enabled: health.ready_for_send_attempt,
      draft_enabled: health.ready_for_draft_attempt,
      refresh_expired: health.refresh_expired,
      sync_over_48_hours: health.sync_over_48_hours,
      provider_verified_now: false,
      readiness_reason: health.reason,
    });
  } catch (error) {
    console.error("Lark connection status failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The connection status is unavailable until its database migration is applied." }, 503);
  }
};

