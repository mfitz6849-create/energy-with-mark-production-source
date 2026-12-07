import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../../functions/api/enquiries.ts", import.meta.url), "utf8");
const assessmentPage = await readFile(new URL("../../free-assessment/index.html", import.meta.url), "utf8");
const siteScript = await readFile(new URL("../../site.js", import.meta.url), "utf8");
const calculatorPage = await readFile(new URL("../../calculator/index.html", import.meta.url), "utf8");
const calculatorScript = await readFile(new URL("../../calculator.js", import.meta.url), "utf8");

test("public intake uses one v2 calculator snapshot type", () => {
  const declarations = source.match(/^type CalculatorSnapshot = .*;$/gm) || [];
  assert.equal(declarations.length, 1, "duplicate type aliases prevent reliable TypeScript compilation");
  assert.match(declarations[0], /schema: "ewm-calculator-snapshot\/v2"/);
  assert.doesNotMatch(source, /schema: "ewm-calculator-snapshot\/v1"/);
});


test("public intake captures and carries supported property sectors into the owner review record", () => {
  for (const sector of ["small_business", "commercial", "manufacturing", "farm_rural", "sporting", "community", "public_facility", "multi_site", "other"]) {
    assert.ok(assessmentPage.includes(`value="${sector}"`), `missing public intake sector ${sector}`);
    assert.ok(source.includes(`"${sector}"`), `missing server allowlist sector ${sector}`);
  }
  assert.match(source, /property_sector: value\.propertySector/);
  assert.match(source, /Property sector:/);
  assert.match(siteScript, /const requestedSector = source\.property_sector \|\| ""/);
});


test("detailed assessment asks for a contact method and carries it into CRM intake", () => {
  assert.match(assessmentPage, /<select name="contact_preference" required>/);
  for (const method of ["email", "phone", "sms"]) {
    assert.match(assessmentPage, new RegExp(`<option value="${method}"(?: selected)?>`), `missing ${method} contact option`);
  }
  assert.match(siteScript, /contact_preference/);
  assert.match(siteScript, /phoneInput\.required = \['phone', 'sms'\]\.includes\(contactPreferenceInput\.value\)/);
  assert.match(calculatorPage, /\/free-assessment\/\?from=detailed/);
  assert.doesNotMatch(calculatorPage, /<select name="contact_preference" required>/);
});
