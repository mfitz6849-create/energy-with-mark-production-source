import { isOwnerApplicationHost, requireOwner, type Env } from "../../../_auth";
import { getCalendarAccessToken } from "./_oauth.js";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isOwnerApplicationHost(new URL(request.url).hostname)) return json({ error: "Owner access required." }, 401);
  const owner = await requireOwner(request, env);
  if (!owner) return json({ error: "Owner access required." }, 401);
  const url = new URL(request.url);
  const start = Date.parse(url.searchParams.get("start") ?? "");
  const end = Date.parse(url.searchParams.get("end") ?? "");
  const now = Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < now - 5 * 60_000 ||
      end <= start || end - start > 31 * 24 * 60 * 60_000) {
    return json({ error: "Choose a future time range of 31 days or less." }, 400);
  }
  try {
    const { accessToken, email } = await getCalendarAccessToken(env);
    const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        timeMin: new Date(start).toISOString(),
        timeMax: new Date(end).toISOString(),
        timeZone: "Australia/Melbourne",
        items: [{ id: "primary" }],
      }),
    });
    const payload = await response.json().catch(() => null);
    const calendar = payload?.calendars?.primary;
    if (!response.ok || !calendar || (Array.isArray(calendar.errors) && calendar.errors.length)) {
      return json({ error: "Calendar availability could not be confirmed." }, 502);
    }
    const providerBusy = Array.isArray(calendar.busy) ? calendar.busy
      .filter((item: any) => Number.isFinite(Date.parse(item?.start)) && Number.isFinite(Date.parse(item?.end)) && Date.parse(item.end) > Date.parse(item.start))
      .map((item: any) => ({ start: item.start, end: item.end })) : [];
    // The same owner may block private time without writing a Calendar event.
    // This endpoint returns time ranges only; labels remain private.
    const rows = await env.DB.prepare("SELECT starts_at,ends_at FROM owner_unavailability_blocks WHERE created_by=? AND status='active' AND datetime(starts_at)<datetime(?) AND datetime(ends_at)>datetime(?) ORDER BY starts_at LIMIT 101")
      .bind(owner.email, new Date(end).toISOString(), new Date(start).toISOString()).all<{ starts_at: string; ends_at: string }>();
    if (!Array.isArray(rows.results) || rows.results.length > 100) {
      return json({ error: "private_blocks_truncated" }, 503);
    }
    const privateBusy = (rows.results ?? []).filter(row => Number.isFinite(Date.parse(row.starts_at)) && Number.isFinite(Date.parse(row.ends_at)) && Date.parse(row.ends_at) > Date.parse(row.starts_at))
      .map(row => ({ start: row.starts_at, end: row.ends_at }));
    const busy = [...providerBusy, ...privateBusy].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    return json({ email, time_zone: "Australia/Melbourne", time_min: new Date(start).toISOString(), time_max: new Date(end).toISOString(), busy });
  } catch (error) {
    const code = error instanceof Error && ["calendar_not_configured", "calendar_not_connected", "calendar_owner_mismatch", "reauthorization_required"].includes(error.message)
      ? error.message : "calendar_availability_unavailable";
    return json({ error: code }, code === "calendar_not_connected" || code === "calendar_not_configured" ? 409 : 503);
  }
};
