import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { validateOwnerTaskCompletion } from "../../functions/api/crm/task-completion-policy.mjs";
import { buildTodayPlan } from "../../functions/api/crm/today-plan-policy.mjs";

const uuid = "03b187fb-c6ba-4c6b-9178-c15e393a8789";
const valid = {
  enquiry_id: uuid, complete_action: true, request_id: "7df27a8c-b22c-4605-92a0-8031b3d50b90",
  completed_action: "Review customer's electricity bill",
  completed_due_at: "2026-10-28T01:00:00.000Z",
  completion_summary: "Customer bill reviewed, waiting on inverter photos.",
  next_action: "Ask customer for inverter photographs",
  next_action_at: "2026-10-29T02:00:00.000Z",
};
test("completion requires a recorded outcome and a different next action with due date", () => {
  const result = validateOwnerTaskCompletion(valid);
  assert.equal(result.error, undefined);
  assert.equal(result.next, valid.next_action);
  assert.equal(validateOwnerTaskCompletion({
    ...valid, completed_due_at: "2026-10-28 01:00:00",
  }).error, undefined, "older SQLite due dates are accepted without changing their stored text");
  assert.match(validateOwnerTaskCompletion({ ...valid, next_action: "" }).error, /saved next action/);
  assert.match(validateOwnerTaskCompletion({ ...valid, next_action: valid.completed_action }).error, /different next action/);
  assert.match(validateOwnerTaskCompletion({ ...valid, completion_summary: "x" }).error, /3–1000/);
  assert.match(validateOwnerTaskCompletion({ ...valid, next_action_at: "" }).error, /valid date/);
  assert.match(validateOwnerTaskCompletion({ ...valid, do_not_contact: false }).error, /separately/);
});
test("completed task remains scoped to the same enquiry and exact persisted due date", () => {
  assert.match(validateOwnerTaskCompletion({ ...valid, enquiry_id: "invalid" }).error, /valid customer/);
  assert.match(validateOwnerTaskCompletion({ ...valid, completed_due_at: "" }).error, /saved due date/);
  assert.match(validateOwnerTaskCompletion({ ...valid, request_id: "reuse" }).error, /save reference/);
});
test("Today prioritised records distinguish a saved task from a suggested new-enquiry action", () => {
  const data = buildTodayPlan({ newToday: [
    { id: "e1", opportunity_id: "o1", name: "One", reference: "E-1", next_action: "", next_action_at: null },
    { id: "e2", opportunity_id: "o2", name: "Two", reference: "E-2", next_action: valid.completed_action, next_action_at: valid.completed_due_at },
  ] });
  assert.equal(data.items[0].saved_action, false);
  assert.equal(data.items[1].saved_action, true);
  assert.equal(data.items[1].saved_action_text, valid.completed_action);
});
test("owner completion is atomic, idempotent, same-origin and cannot alter contact permissions", async () => {
  const route = await readFile(new URL("../../functions/api/crm/enquiries.ts",import.meta.url),"utf8");
  assert.match(route,/validateOwnerTaskCompletion/);
  assert.match(route,/request\.headers\.get\("Origin"\) !== new URL\(request\.url\)\.origin/);
  assert.match(route,/owner-task-completed:/);
  assert.match(route,/prior\.enquiry_id === value\.id/);
  assert.match(route,/current\.next_action !== value\.completed \|\| current\.next_action_at !== value\.expectedDue/);
  assert.match(route,/env\.DB\.batch\(\[/);
  assert.match(route,/event_type,summary,details_json,occurred_at/);
  assert.match(route,/evidence_class: "owner_reported"/);
  assert.match(route,/if \(body\.do_not_contact !== undefined/);
});
test("visible owner UI can save and complete without sending messages or mutating calendar", async () => {
  const ui = await readFile(new URL("../../crm/today-summary-view.mjs",import.meta.url),"utf8");
  assert.match(ui,/method: "PATCH"/);
  assert.match(ui,/completion_summary: outcome\.value\.trim\(\)/);
  assert.match(ui,/completed_due_at: item\.scheduled_at/);
  assert.match(ui,/request_id: complete\.dataset\.requestId/);
  assert.match(ui,/melbourneLocalInstant/);
  assert.doesNotMatch(ui,/\/api\/crm\/communications\/send|calendar\/events|method: "POST"/);
});
