import assert from "node:assert/strict";
import test from "node:test";
import { ANONYMOUS_ACTIVITY_EVENT_NAMES, summarizeAnonymousEvents } from "../../functions/anonymous-analytics-policy.mjs";
import { onRequestPost } from "../../functions/api/analytics.ts";
import { melbourneDateKey } from "../../functions/melbourne-time.mjs";

test("anonymous activity summary includes only allowlisted event names and valid daily counts", () => {
  const summary = summarizeAnonymousEvents([
    { event_name: "calculator_start", day: "2026-10-26", event_count: 4 },
    { event_name: "calculator_start", day: "2026-10-25", event_count: 2 },
    { event_name: "calculator_complete", day: "2026-10-26", event_count: 1 },
    { event_name: "customer_email", day: "2026-10-26", event_count: 1 },
    { event_name: "calculator_error", day: "2026-02-31", event_count: 9 },
    { event_name: "calculator_pdf_download", day: "2026-10-25", event_count: -1 },
  ]);
  assert.equal(summary.total_events, 7);
  assert.equal(summary.event_counts.length, ANONYMOUS_ACTIVITY_EVENT_NAMES.length);
  assert.equal(summary.event_counts.find(item => item.event_name === "calculator_start").count, 6);
  assert.deepEqual(summary.daily_counts, [
    { day: "2026-10-25", count: 2 },
    { day: "2026-10-26", count: 5 },
  ]);
});

test("empty activity returns every approved event with a zero count", () => {
  const summary = summarizeAnonymousEvents([]);
  assert.equal(summary.total_events, 0);
  assert.ok(summary.event_counts.every(item => item.count === 0));
  assert.deepEqual(summary.daily_counts, []);
});


function analyticsEnv() {
  const calls = [];
  const DB = {
    prepare(sql) {
      return { sql, values: [], bind(...values) { this.values = values; return this; } };
    },
    async batch(statements) { calls.push(statements); return []; },
  };
  return { env: { DB }, calls };
}

test("anonymous analytics accepts allowlisted events, stores only a short-lived event id, and batches bounded aggregation", async () => {
  const { env, calls } = analyticsEnv();
  const eventId = "5c30c000-1f00-4c00-8000-000000000001";
  const request = new Request("https://energywithmark.com.au/api/analytics", {
    method: "POST",
    headers: { origin: "https://energywithmark.com.au", "content-type": "application/json" },
    body: JSON.stringify({ event_name: "calculator_start", event_id: eventId, email: "must-not-be-stored@example.com" }),
  });
  const response = await onRequestPost({ request, env });
  assert.equal(response.status, 202);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 3);
  assert.match(calls[0][0].sql, /DELETE FROM anonymous_analytics_event_receipts/);
  assert.match(calls[0][1].sql, /DELETE FROM anonymous_analytics_daily_counts/);
  assert.match(calls[0][2].sql, /INSERT OR IGNORE INTO anonymous_analytics_event_receipts/);
  assert.deepEqual(calls[0][2].values, [eventId, "calculator_start", melbourneDateKey()]);
  assert.doesNotMatch(calls[0].map(item => item.sql).join(" "), /email|ip_address|user_agent/i);
});

test("anonymous analytics rejects cross-origin, invalid names, and malformed event identifiers before database writes", async () => {
  const { env, calls } = analyticsEnv();
  const base = { method: "POST", headers: { "content-type": "application/json" } };
  const originFailure = await onRequestPost({ request: new Request("https://energywithmark.com.au/api/analytics", { ...base, headers: { ...base.headers, origin: "https://other.example" }, body: JSON.stringify({ event_name: "calculator_start" }) }), env });
  assert.equal(originFailure.status, 403);
  const nameFailure = await onRequestPost({ request: new Request("https://energywithmark.com.au/api/analytics", { ...base, headers: { ...base.headers, origin: "https://energywithmark.com.au" }, body: JSON.stringify({ event_name: "customer_email" }) }), env });
  assert.equal(nameFailure.status, 400);
  const idFailure = await onRequestPost({ request: new Request("https://energywithmark.com.au/api/analytics", { ...base, headers: { ...base.headers, origin: "https://energywithmark.com.au" }, body: JSON.stringify({ event_name: "calculator_start", event_id: "not-a-uuid" }) }), env });
  assert.equal(idFailure.status, 400);
  assert.equal(calls.length, 0);
});
