import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../../../calculator/index.html", import.meta.url), "utf8");
const js = await readFile(new URL("../../../calculator.js", import.meta.url), "utf8");
const assessmentHtml = await readFile(new URL("../../../free-assessment/index.html", import.meta.url), "utf8");

test("detailed calculator supports commercial properties and keeps contact consent in a separate assessment", () => {
  assert.match(html, /<form id="detailed-calculator"/);
  for (const type of ["business", "farm", "community"]) {
    assert.match(html, new RegExp('<option value="' + type + '"'));
  }
  assert.match(html, /\/free-assessment\/\?from=detailed/);
  assert.doesNotMatch(html, /<form id="calculator-assessment-form"/);
  assert.match(assessmentHtml, /name="consent" type="checkbox" value="yes" required/);
  assert.match(js, /\["business", "farm", "community"\]\.includes\(data\.property_type\)/);
  assert.match(js, /not used in the online estimate/);
});

test("changing to a residential property clears hidden site-operation details", () => {
  assert.match(js, /if \(!show\)[\s\S]*?hours\.value = ""[\s\S]*?pattern\.value = ""/);
});
