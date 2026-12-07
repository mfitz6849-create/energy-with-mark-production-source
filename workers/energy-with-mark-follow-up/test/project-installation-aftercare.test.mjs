import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../../../functions/api/crm/project-milestones.ts", import.meta.url), "utf8");
const crm = await readFile(new URL("../../../crm.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("owner-confirmed completed installation records a durable installation event and enters aftercare atomically", () => {
  assert.ok(route.includes('const enterAftercare = ((action === "installation_outcome_confirmed" && outcome === "completed" && !hasProjectException)'));
  assert.match(route, /action: "installation_confirmed", opensolar_project_id: pkg\.opensolar_project_id/);
  assert.match(route, /: enterAftercare \? "aftercare" : null/);
  assert.match(route, /const statements = \[insertMilestone\];[\s\S]*?if \(insertInstallationConfirmed\) statements\.push\(insertInstallationConfirmed\);[\s\S]*?statements\.push\(updateProject\);[\s\S]*?await env\.DB\.batch\(statements\)/);
});

test("installation confirmation cannot be asserted directly or entered for an unresolved issue outcome", () => {
  assert.match(route, /if \(action === "installation_confirmed"\) return json\(\{ error: "Installation confirmation is recorded only from a verified owner installation outcome\."/);
  assert.match(route, /&& outcome === "completed"\s*&& !hasProjectException/);
  assert.match(route, /owner_confirmed: true/);
});

test("review invitation requires a dated, owner-verified customer satisfaction message", () => {
  assert.ok(route.includes('action === "customer_review_request_ready_recorded"'));
  assert.ok(route.includes('!eventDate || !reference.startsWith("Lark:")'));
  assert.ok(crm.includes("Date of the customer's positive satisfaction message"));
  assert.ok(worker.includes('String(item.evidence_reference || "").startsWith("Lark:")'));
  assert.ok(worker.includes("item.owner_confirmed === true"));
  assert.ok(route.includes("eventDate < latestCompletedEventDate"));
  assert.ok(worker.includes("String(item.event_date) >= installDate"));
});

test("referral is one customer-led share-link touch only after recorded satisfaction and with marketing permission", () => {
  assert.ok(worker.includes('{ days: 90, reason: "referral" }'));
  assert.ok(worker.includes('const referralTouch = touch === 90 && touchPlan.reason === "referral"'));
  assert.ok(worker.includes('"honest_review", "referral"'));
  assert.ok(worker.includes('marketingDenied = marketingReason && Number(row.marketing_consent) !== 1'));
  assert.ok(worker.includes('Please do not send anyone\'s name or contact details without their permission.'));
  assert.ok(worker.includes('const referralReplyHold = referralTouch && Boolean(reply?.received_at)'));
  assert.ok(worker.includes(': referralTouch\n          ? baseContactDenied || projectException || referralReplyHold\n          : denied;'));
});

test("completed-with-issues stays out of aftercare until the final issue is owner-confirmed resolved", () => {
  assert.ok(route.includes('action === "project_exception_resolved" && latestOutcome === "completed_with_issues" && resolvesFinalProjectException'));
  assert.ok(route.includes('aftercare_owner_review_task_recorded: (latestOutcome === "completed" || (latestOutcome === "completed_with_issues" && has("installation_confirmed")))'));
  assert.ok(worker.includes('|| !["completed", "completed_with_issues"].includes(String(m?.outcome))'));
  assert.ok(worker.includes('if (m.outcome === "completed_with_issues" && !confirmedAftercare) continue;'));
});
