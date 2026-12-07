import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { summarizeAnonymousEvents } from "../../anonymous-analytics-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

const TABLES = [
  "anonymous_analytics_events",
  "anonymous_detailed_calculator_events",
  "anonymous_calculator_quality_events",
] as const;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const owner = isOwnerApplicationHost(url.hostname) ? await requireOwner(request, env) : null;
  if (!owner) return json({ error: "Owner access required." }, 401);

  try {
    const results = await Promise.all([
      ...TABLES.map(table => env.DB.prepare(
        `SELECT event_name,substr(occurred_at,1,10) AS day,COUNT(*) AS event_count
         FROM ${table} WHERE datetime(occurred_at)>=datetime('now','-30 days')
         GROUP BY event_name,substr(occurred_at,1,10)`,
      ).all<{ event_name: string; day: string; event_count: number }>()),
      env.DB.prepare(
        `SELECT event_name,event_day AS day,event_count FROM anonymous_analytics_daily_counts
         WHERE event_day>=date('now','-29 days')`,
      ).all<{ event_name: string; day: string; event_count: number }>(),
    ]);
    const rows = results.flatMap(result => result.results ?? []);
    return json({ period_days: 30, ...summarizeAnonymousEvents(rows) });
  } catch {
    return json({ error: "Anonymous website activity is unavailable." }, 503);
  }
};

