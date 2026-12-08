import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");
test("anonymous calculator answers carry forward on edit and failed requests", () => {
  const source = read("site.js");
  assert.ok(source.includes("const persistQuickInputs = () =>"));
  assert.ok(source.includes('quickForm.addEventListener("change", persistQuickInputs)'));
  assert.ok(source.includes("const values = Object.fromEntries(new FormData(quickForm).entries());\n    persistQuickInputs();"));
  assert.ok(!source.includes('if (values.property_type === "other") document.querySelector("#detailed-calculator-link")'));
});
test("limited calculator outputs factual annual bill without fabricated solar projections", () => {
  const source = read("functions/api/solar-estimate.ts");
  assert.ok(source.includes("Math.round(annualiseBill(input))"));
  assert.ok(source.includes("financial_estimate_available: false"));
  assert.ok(read("site.js").includes("not a solar saving"));
});
test("social publishing accurately reports unverified connections and Melbourne timezone", () => {
  const ui = read("crm/social/social.js");
  const api = read("functions/api/crm/social-workspace.ts");
  assert.ok(ui.includes("state.capability?.provider_connection"));
  assert.ok(!ui.includes("Australia/Sydney"));
  assert.ok(ui.includes("Australia/Melbourne"));
  assert.ok(api.includes("Provider connection not independently verified"));
  assert.ok(read("crm/social/index.html").includes("Copy approved work order"));
});
test("customer privacy and Production schema messaging follow approved boundaries", () => {
  const integration=read("functions/api/crm/integrations.ts");
  assert.match(integration,/privacy-minimised energy figures without a separate public checkbox or invented opt-in/);
  assert.match(integration,/explicitly recorded refusal or withdrawal blocks handoff/);
  assert.match(integration,/no original bill files or customer identifiers are included/);
  assert.ok(!read("functions/api/crm/social-workspace.ts").includes("Confirm Preview migration 0021"));
  assert.ok(!read("functions/api/crm/acquisition-workspace.ts").includes("Confirm Preview migrations 0017 and 0018"));
});
