import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Today customer-work button passes the full task to the record navigator", async () => {
  const source = await readFile(new URL("../../crm/today-plan.mjs", import.meta.url), "utf8");
  assert.match(source, /function openCustomerAction\(task\)/);
  assert.match(source, /const id = task\?\.id/);
  assert.match(source, /button\.addEventListener\("click", \(\) => openCustomerAction\(task\)\)/);
  assert.doesNotMatch(source, /openCustomerAction\(task\.id\)/);
  assert.match(source, /task\?\.item\?\.next_action/);
  assert.match(source, /document\.getElementById\(/);
});

test("CRM property joins guard the current customer while retaining consent and calculator context", async () => {
  const source = await readFile(new URL("../../functions/api/crm/enquiries.ts", import.meta.url), "utf8");
  assert.match(source, /LEFT JOIN properties pr ON pr\.id = o\.property_id AND pr\.person_id = o\.person_id/);
  assert.match(source, /JOIN properties p ON p\.id = x\.property_id AND p\.person_id = x\.person_id/);
  assert.match(source, /assessmentAiSharingDecision/);
  assert.match(source, /calculator_snapshot: calculatorSnapshot/);
  assert.match(source, /validateOwnerTaskCompletion/);
});
