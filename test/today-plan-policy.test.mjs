import test from "node:test";
import assert from "node:assert/strict";
import { buildTodayPlan } from "../crm/today-plan-policy.mjs";

test("interprets saved D1 UTC task deadlines consistently on Melbourne owner screens", () => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = "Australia/Melbourne";
  try {
    const [task] = buildTodayPlan([{
      id: "synthetic",
      name: "EWM-AUDIT-TEST-001",
      status: "new",
      stage: "enquiry_received",
      next_action: "Review enquiry",
      next_action_at: "2026-11-04 00:30:40",
    }], new Date("2026-11-05T02:00:00.000Z"));

    assert.equal(task.label, "Overdue");
    assert.equal(task.due.toISOString(), "2026-11-04T00:30:40.000Z");
    assert.equal(
      new Intl.DateTimeFormat("en-AU", {
        timeZone: "Australia/Melbourne",
        hour: "numeric",
        minute: "2-digit",
      }).format(task.due),
      "11:30 am",
    );
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});
