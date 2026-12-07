import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const siteSource = readFileSync(new URL("../../site.js", import.meta.url), "utf8");
const calculatorSource = readFileSync(new URL("../../calculator.js", import.meta.url), "utf8");
const calculatorPage = readFileSync(new URL("../../calculator/index.html", import.meta.url), "utf8");

function assignmentSource(name) {
  const start = siteSource.indexOf("const " + name + " = ");
  assert.notEqual(start, -1, "missing helper: " + name);
  const open = siteSource.indexOf("{", start);
  assert.notEqual(open, -1, "missing helper body: " + name);
  let depth = 0;
  for (let i = open; i < siteSource.length; i++) {
    if (siteSource[i] === "{") depth++;
    if (siteSource[i] === "}") {
      depth--;
      if (depth === 0) {
        const end = siteSource.indexOf(";", i);
        assert.notEqual(end, -1, "missing helper terminator: " + name);
        return siteSource.slice(start, end + 1);
      }
    }
  }
  assert.fail("unterminated helper: " + name);
}

function readDetailed(storage) {
  const source = [
    assignmentSource("readSessionJson"),
    assignmentSource("readDetailedCalculatorInput"),
    "readDetailedCalculatorInput()",
  ].join("\n");
  const value = vm.runInNewContext(source, {
    sessionStorage: { getItem: (key) => Object.hasOwn(storage, key) ? storage[key] : null },
  });
  return value === null ? null : JSON.parse(JSON.stringify(value));
}

test("detailed calculator v2 inputs carry into the standard enquiry form", () => {
  const input = { property_type: "business", postcode: "3010", bill_total: "620", bill_days: "91" };
  const storage = { ewm_detailed_check_v2: JSON.stringify({ input, estimate: { status: "estimate" } }) };
  assert.deepEqual(readDetailed(storage), input);
  assert.match(siteSource, /const detailed = readDetailedCalculatorInput\(\);/);
  assert.match(siteSource,/sourceMode === "detailed" \? detailed : sourceMode === "quick" \? quick : null/);
});

test("legacy v1 input remains a fallback and malformed v2 does not hide it", () => {
  const legacy = { property_type: "home", postcode: "2000", bill_total: "410", bill_days: "90" };
  assert.deepEqual(readDetailed({ ewm_detailed_check_v1: JSON.stringify(legacy) }), legacy);
  assert.deepEqual(readDetailed({
    ewm_detailed_check_v2: "{",
    ewm_detailed_check_v1: JSON.stringify(legacy),
  }), legacy);
});

test("reader and writer use the same detailed-calculator v2 key", () => {
  assert.match(siteSource, /ewm_detailed_check_v2/);
  assert.match(calculatorSource, /const summaryKey = "ewm_detailed_check_v2"/);
  assert.match(calculatorSource, /sessionStorage\.setItem\(summaryKey, JSON\.stringify\(\{\s*input: data/);
});


test("detailed estimate stays anonymous and only the standard assessment form asks for contact details", () => {
 const calculatorStart = calculatorPage.indexOf('<form id="detailed-calculator"');
 const calculatorEnd = calculatorPage.indexOf("</form>",calculatorStart);
 const resultsStart = calculatorPage.indexOf('<section id="calculator-results"');
 assert.ok(calculatorStart>=0 && calculatorEnd>calculatorStart && resultsStart>calculatorEnd);
 assert.doesNotMatch(calculatorPage.slice(calculatorStart,calculatorEnd),/name="(?:name|email|phone|consent)"/);
 assert.doesNotMatch(calculatorPage,/id="calculator-assessment-form"/);
 const assessment=readFileSync(new URL("../../free-assessment/index.html",import.meta.url),"utf8");
 assert.match(assessment,/<form id="enquiry-form"/);
 assert.match(assessment,/name="consent" type="checkbox" value="yes" required/);
 assert.match(calculatorPage,/data-detailed-handoff href="\/free-assessment\/\?from=detailed&amp;request=assessment#enquire"/);
});

function hydrateDetailedCalculatorFromQuick(quick) {
  const names = ["property_type", "postcode", "usage_timing", "existing_solar", "bill_total", "bill_days"];
  const fields = new Map(names.map((name) => [name, { value: "", addEventListener() {} }]));
  const form = { elements: { namedItem: (name) => fields.get(name) || null }, addEventListener() {} };
  const start = calculatorSource.indexOf("const quick = (() =>");
  const end = calculatorSource.indexOf('form?.addEventListener("focusin"', start);
  assert.ok(start >= 0 && end > start);
  const hydration = calculatorSource.slice(start, end);
  vm.runInNewContext(hydration, {
    form,
    document: { querySelector: () => null },
    sessionStorage: {
      getItem: (key) => key === "ewm_quick_check_v1" ? JSON.stringify(quick) : null,
    },
  });
  return Object.fromEntries([...fields.entries()].map(([name, field]) => [name, field.value]));
}

test("quick calculator answers prefill the detailed calculator", () => {
  const result = hydrateDetailedCalculatorFromQuick({
    property_type: "business",
    postcode: "3010",
    usage_timing: "evening",
    existing_solar: "no",
    bill: "420",
    billing_frequency: "quarterly",
  });
  assert.deepEqual(result, {
    property_type: "business",
    postcode: "3010",
    usage_timing: "evening",
    existing_solar: "no",
    bill_total: "420",
    bill_days: 91,
  });
});

 
test("a conflicting home and non-residential sector requires a corrected property type before detailed estimating", () => {
  const names = ["property_type", "postcode", "usage_timing", "existing_solar", "bill_total", "bill_days"];
  const fields = new Map(names.map((name) => [name, { value: "", addEventListener() {} }]));
  const notices = [];
  const form = { elements: { namedItem: (name) => fields.get(name) || null }, prepend: (notice) => notices.push(notice), addEventListener() {} };
  const start = calculatorSource.indexOf("const quick = (() =>");
  const end = calculatorSource.indexOf('form?.addEventListener("focusin"', start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(calculatorSource.slice(start, end), {
    form,
    sessionStorage: { getItem: (key) => key === "ewm_quick_check_v1" ? JSON.stringify({ property_type: "home", property_sector: "small_business", bill: "420", billing_frequency: "quarterly" }) : null },
    document: { querySelector: () => null, createElement: () => ({ setAttribute() {} }) },
  });
  assert.equal(fields.get("property_type").value, "");
  assert.equal(notices.length, 1);
  assert.match(notices[0].textContent, /do not match/i);
});

test("contact choices carry calculator context into the standard enquiry without counting as an assessment request", () => {
  assert.match(siteSource, /querySelectorAll\("\.contact-choice"\)\.forEach\(link => link\.addEventListener\("click", \(\) => \{\s*carryQuickInputsToEnquiry\(\);\s*quickCheckEvent\("contact_selected"\);/);
  assert.match(calculatorPage, /href="\/free-assessment\/\?from=detailed&amp;next=contact#enquire"/);
  assert.match(siteSource, /if \(continuation\.get\("next"\) !== "contact"\) quickCheckEvent\("assessment_selected"\);/);
});

test("additional bill, tariff, future-load, existing-system and battery details stay optional", () => {
  const fieldTag = (name) => {
    const tag = [...calculatorPage.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)]
      .map((match) => match[0]).find((tag) => tag.includes(`name="${name}"`));
    assert.ok(tag, `expected calculator field ${name}`);
    return tag;
  };
  for (const name of [
    "kwh_period", "tariff_type", "daily_supply_charge", "flat_rate", "peak_rate",
    "offpeak_rate", "controlled_rate", "fit_rate", "future_loads", "existing_pv_size_kw",
    "existing_pv_generation_kwh", "existing_pv_export_kwh", "battery_status",
    "battery_interest", "battery_usable_kwh", "battery_install_date", "battery_quote_aud",
  ]) {
    assert.doesNotMatch(fieldTag(name), /\srequired(?:\s|=|>)/i, `${name} must remain optional`);
  }
  for (const name of ["property_type", "postcode", "bill_total", "bill_days", "existing_solar"]) {
    assert.match(fieldTag(name), /\srequired(?:\s|=|>)/i, `${name} is a core estimate input`);
  }
  const calculatorStart = calculatorPage.indexOf('<form id="detailed-calculator"');
  const calculatorEnd = calculatorPage.indexOf("</form>", calculatorStart);
  const resultsStart = calculatorPage.indexOf('<section id="calculator-results"');
  assert.ok(calculatorEnd > calculatorStart && resultsStart > calculatorEnd);
});



test("assessment property sector follows the selected detailed property type", () => {
  const start = calculatorSource.indexOf("function resolveAssessmentPropertySector(");
  const open = calculatorSource.indexOf("{", start);
  assert.ok(start >= 0 && open > start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < calculatorSource.length; i++) {
    if (calculatorSource[i] === "{") depth++;
    if (calculatorSource[i] === "}" && --depth === 0) { end = i + 1; break; }
  }
  assert.ok(end > open);
  const resolve = vm.runInNewContext(calculatorSource.slice(start, end) + "\nresolveAssessmentPropertySector");
  assert.equal(resolve("home", "small_business"), "residential");
  assert.equal(resolve("apartment", "residential"), "apartment");
  assert.equal(resolve("business", "manufacturing"), "manufacturing");
  assert.equal(resolve("business", "farm_rural"), "small_business");
  assert.equal(resolve("farm", null), "farm_rural");
  assert.equal(resolve("community", "sporting"), "sporting");
  assert.equal(resolve("other", "community"), "other");
  assert.match(calculatorSource, /property_sector: assessmentPropertySector/);
  assert.ok(calculatorSource.includes("Property sector: ${assessmentPropertySector}."));
});

test("direct personal assessment is available without a prior estimate", () => {
  const homepage = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(homepage, /href="\/free-assessment\/\?request=assessment#enquire"/);
  const assessment = readFileSync(new URL("../../free-assessment/index.html", import.meta.url), "utf8");
  assert.match(assessment, /<option>Free personal energy assessment<\/option>/);
  assert.match(siteSource, /continuation\.get\("request"\) === "assessment"/);
  assert.match(calculatorSource, /new URLSearchParams\(location\.search\)\.get\("request"\)/);
  assert.match(calculatorSource, /assessmentIntent === "assessment"[^\{]*\{\s*next\.hidden = false;/);
  assert.match(calculatorSource, /if \(!lastEstimate\)\s*\{\s*if \(!form\?\.reportValidity\(\)\)/);
  assert.match(calculatorSource, /const hasReviewedEstimate = lastEstimate\?\.status === "estimate"/);
  assert.match(calculatorSource, /hasReviewedEstimate \? \{ calculator_snapshot:/);
  assert.match(calculatorSource, /not been modelled or verified/);
});

test("direct-contact carry keeps a conflicting sector visible for owner review without preselecting it", () => {
  const start = siteSource.indexOf("function assessmentSectorMatchesPropertyType(");
  const open = siteSource.indexOf("{", start);
  assert.ok(start >= 0 && open > start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < siteSource.length; i++) {
    if (siteSource[i] === "{") depth++;
    if (siteSource[i] === "}" && --depth === 0) { end = i + 1; break; }
  }
  assert.ok(end > open);
  const matches = vm.runInNewContext(siteSource.slice(start, end) + "\nassessmentSectorMatchesPropertyType");
  assert.equal(matches("home", "small_business"), false);
  assert.equal(matches("home", "residential"), true);
  assert.equal(matches("business", "manufacturing"), true);
  assert.equal(matches("farm", "manufacturing"), false);
  assert.match(siteSource, /!propertySector\.value && sectorMatchesType/);
  assert.match(siteSource, /needs confirmation because it does not match the selected property type/);
});
