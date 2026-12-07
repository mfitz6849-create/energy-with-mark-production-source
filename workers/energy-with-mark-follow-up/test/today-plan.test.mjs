import test from "node:test";
import assert from "node:assert/strict";
import { buildTodayPlan } from "../../../crm/today-plan-policy.mjs";

const now = new Date("2026-10-27T02:00:00.000Z");

test("Today prioritizes overdue work, then new leads, follow-ups and owner reviews", () => {
  const plan = buildTodayPlan([
    { id: "review", name: "Owner review", status: "reviewing", customer_progress: "awaiting_owner_review" },
    { id: "future", name: "Follow-up", status: "contacted", next_action: "Call after requested date", next_action_at: "2026-10-30T01:00:00.000Z" },
    { id: "new", name: "New lead", status: "new", next_action: "Review enquiry", next_action_at: "2026-10-27T01:00:00.000Z" },
    { id: "late", name: "Overdue", status: "contacted", next_action: "Review owner promise", next_action_at: "2026-10-26T01:00:00.000Z" },
  ], now);

  assert.deepEqual(plan.map(task => task.id), ["late", "new", "future", "review"]);
  assert.equal(plan[0].label, "Overdue");
  assert.equal(plan[1].label, "New enquiry");
  assert.equal(plan[2].label, "Upcoming");
  assert.equal(plan[3].label, "Owner review");
});

test("Today excludes closed enquiries and does not infer a customer message", () => {
  const plan = buildTodayPlan([
    { id: "closed", name: "Closed", status: "closed", next_action: "Review enquiry" },
    { id: "new", name: "New", status: "new" },
  ], now);

  assert.deepEqual(plan.map(task => task.id), ["new"]);
  assert.match(plan[0].detail, /No customer message is sent/);
});

test("Today uses Melbourne calendar dates for due labels", () => {
  const plan = buildTodayPlan([
    { id: "today", name: "Today", status: "contacted", next_action: "Owner action", next_action_at: "2026-10-27T01:00:00.000Z" },
  ], now);
  assert.equal(plan[0].label, "Due today");
});

