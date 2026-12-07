import type { Env } from "../_auth";
import {melbourneDateKey} from "../melbourne-time.mjs";

const allowedEvents = new Set([
  "calculator_start",
  "calculator_complete",
  "assessment_selected",
  "sunspot_selected",
  "contact_selected",
  "detailed_calculator_selected",
  "battery_comparison_selected",
  "detailed_calculator_start",
  "detailed_calculator_complete",
  "detailed_calculator_error",
  "calculator_error",
  "calculator_pdf_download",
]);
const eventIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return json({ error: "Same-origin request required." }, 403);

  const raw = await request.text();
  if (raw.length > 512) return json({ error: "Invalid event." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: "Invalid event." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid event." }, 400);
  const value = body as Record<string, unknown>;
  const eventName = typeof value.event_name === "string" ? value.event_name : "";
  if (!allowedEvents.has(eventName)) return json({ error: "Invalid event." }, 400);
  if (value.event_id !== undefined && (typeof value.event_id !== "string" || !eventIdPattern.test(value.event_id))) {
    return json({ error: "Invalid event." }, 400);
  }

  const eventId = typeof value.event_id === "string" ? value.event_id : crypto.randomUUID();
  const eventDay = melbourneDateKey();
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM anonymous_analytics_event_receipts WHERE event_day < date(?,'-1 day')").bind(eventDay),
      env.DB.prepare("DELETE FROM anonymous_analytics_daily_counts WHERE event_day < date(?,'-89 days')").bind(eventDay),
      env.DB.prepare("INSERT OR IGNORE INTO anonymous_analytics_event_receipts (event_id, event_name, event_day) VALUES (?, ?, ?)")
        .bind(eventId, eventName, eventDay),
    ]);
    return json({ ok: true }, 202);
  } catch (error) {
    console.error("Anonymous analytics event failed", error);
    return json({ error: "Event could not be recorded." }, 503);
  }
};
