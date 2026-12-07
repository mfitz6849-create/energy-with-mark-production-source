import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [home, quick, quickScript, detail, detailScript, assessment] = await Promise.all([
  read("../../index.html"),
  read("../../energy-check/index.html"),
  read("../../site.js"),
  read("../../calculator/index.html"),
  read("../../calculator.js"),
  read("../../free-assessment/index.html"),
]);

test("the universal anonymous check is separate from the consented enquiry", () => {
  const start = quick.indexOf('<form id="quick-calculator">');
  const end = quick.indexOf("</form>", start);
  assert.ok(start >= 0 && end > start, "60-second check exists");
  const anonymous = quick.slice(start, end);
  for (const name of ["property_type", "postcode", "bill", "billing_frequency", "usage_timing", "existing_solar"])
    assert.ok(anonymous.includes('name="' + name + '"'), "anonymous check includes " + name);
  for (const name of ["name", "email", "phone", "consent", "marketing_consent"])
    assert.ok(!anonymous.includes('name="' + name + '"'), "anonymous check excludes " + name);
  assert.match(home, /href="\/energy-check\/"/);
  assert.match(home, /href="\/free-assessment\//);
  assert.match(assessment, /<form id="enquiry-form"/);
  assert.match(assessment, /name="consent" type="checkbox" value="yes" required/);
  assert.match(quickScript, /fetch\("\/api\/solar-estimate"/);
  assert.match(quickScript, /fetch\("\/api\/enquiries"/);
});

test("customers can deliberately carry battery interest from the quick check to detailed calculator", () => {
  assert.match(quick, /id="battery-comparison-link"[^>]*href="\/calculator\/\?battery_interest=compare#battery-comparison"/);
  assert.match(detail, /<fieldset id="battery-comparison">/);
  assert.match(detail, /name="battery_interest"/);
  assert.match(detail, /value="compare">Compare if suitable/);
  assert.match(detailScript, /new URLSearchParams\(location\.search\)\.get\("battery_interest"\)/);
  assert.match(detailScript, /batteryInterest\.value = "compare"/);
  assert.match(detail, /Battery comparison remains indicative; inverter compatibility/);
});

test("energy estimate, private PDF and optional contact are described accurately", () => {
  assert.match(quick, /We send your answers to our energy check service/);
  assert.match(quick, /We don't save them under your name unless you also send an enquiry or ask for a personal assessment/);
  assert.match(quick, /Your name, bill and other personal details are not sent to PVGIS/);
  assert.match(detail, /comparison is calculated by Energy With Mark.s estimate service; the branded PDF is assembled in your browser/);
  assert.doesNotMatch(detail, /The estimate is generated in your browser/);
  assert.match(detail, /Download my Energy Snapshot \(3-page PDF\)/);
  assert.match(detail, /Your estimate is not saved on our server unless you separately submit the consented personal assessment request/);
  assert.doesNotMatch(detail, /name="consent" type="checkbox"/);
  assert.match(assessment, /name="consent" type="checkbox" value="yes" required/);
  assert.match(assessment, /name="marketing_consent" type="checkbox"/);
});
