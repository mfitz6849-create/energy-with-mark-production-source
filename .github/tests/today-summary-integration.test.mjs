import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { melbourneDayBounds, melbourneNextDayBounds } from "../../functions/api/crm/today-summary-policy.mjs";
import { buildTodayPlan } from "../../functions/api/crm/today-plan-policy.mjs";

test("Today uses Melbourne day boundaries through daylight saving", () => {
  const spring = melbourneDayBounds(new Date("2026-10-03T16:00:00Z"));
  assert.deepEqual([spring.day, spring.start, spring.end],
    ["2026-10-04", "2026-10-03T14:00:00.000Z", "2026-10-04T13:00:00.000Z"]);
  const autumn = melbourneDayBounds(new Date("2026-04-04T16:00:00Z"));
  assert.deepEqual([autumn.day, autumn.start, autumn.end],
    ["2026-04-05", "2026-04-04T13:00:00.000Z", "2026-04-05T14:00:00.000Z"]);
  const next = melbourneNextDayBounds(new Date("2026-10-03T12:00:00Z"));
  assert.equal(next.day, "2026-10-04");
  assert.equal(next.end, "2026-10-04T13:00:00.000Z");
});

test("Today plan prioritises obligations without duplicate opportunities or writes", () => {
  const overdue = [{ id:"e1", opportunity_id:"o1", reference:"E1", name:"A", next_action:"Call" }];
  const newToday = [{ id:"e2", opportunity_id:"o2", reference:"E2", name:"B" }];
  const dueToday = [{ ...overdue[0], id:"e3" }, { id:"e4", opportunity_id:"o4", reference:"E4", name:"C", next_action:"Review bill" }];
  const active = [{ id:"e5", opportunity_id:"o5", reference:"E5", name:"D" }];
  const input = { overdue, newToday, dueToday, active };
  const before = JSON.stringify(input);
  const plan = buildTodayPlan(input);
  assert.deepEqual(plan.items.map(item=>item.id),["e1","e2","e4","e5"]);
  assert.deepEqual(plan.items.map(item=>item.priority),["urgent","new","due","unplanned"]);
  assert.equal(JSON.stringify(input), before);
});

test("Today endpoint is owner-only, read-only, and never assumes Calendar access", async () => {
  const route = await readFile(new URL("../../functions/api/crm/today-summary.ts",import.meta.url),"utf8");
  assert.match(route,/isOwnerApplicationHost\(new URL\(request\.url\)\.hostname\)/);
  assert.match(route,/requireOwner\(request, env\)/);
  assert.match(route,/export const onRequestGet/);
  assert.doesNotMatch(route,/export const onRequest(?:Post|Patch|Put|Delete)/);
  assert.doesNotMatch(route,/\b(?:INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM)\b/i);
  assert.match(route,/appointments: \{ status: "unavailable", count: null/);
  assert.match(route,/busy intervals only/);
  assert.match(route,/buildTodayPlan/);
});


test("Today partitions past and upcoming tasks against the same current instant", async () => {
  const route = await readFile(new URL("../../functions/api/crm/today-summary.ts",import.meta.url),"utf8");
  const view = await readFile(new URL("../../crm/today/whole-day-view.mjs",import.meta.url),"utf8");
  assert.match(route,/const now = new Date\(\);\s*const nowIso = now\.toISOString\(\);/);
  assert.ok(route.includes("AND datetime(o.next_action_at)<datetime(?)"));
  assert.ok(route.includes("ORDER BY o.next_action_at ASC LIMIT 50`, nowIso)"));
  assert.ok(route.includes("AND datetime(o.next_action_at)>=datetime(?) AND datetime(o.next_action_at)<datetime(?)"));
  assert.ok(route.includes("ORDER BY o.next_action_at ASC LIMIT 50`, nowIso, bounds.end)"));
  assert.ok(view.includes("Date.parse(date)<Date.now()"));
  assert.ok(view.includes("Overdue · "));
});
