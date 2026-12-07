import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../../calculator.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../../calculator/index.html", import.meta.url), "utf8");

function between(startText, endText) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start + startText.length);
  assert.ok(start >= 0 && end > start, `Could not locate calculator source block: ${startText}`);
  return source.slice(start, end);
}

test("invalidation clears the paired estimate and PDF inputs and rejects an old network generation", () => {
  const helper = between("function discardEstimateRetainingInputs() {", "const assessmentContactPreference");
  const download = { disabled: false };
  const removed = [];
  const state = vm.runInNewContext(`
    let lastEstimate = { status: "estimate", postcode: "3000" };
    let lastSnapshot = { postcode: "3000" };
    let calculationGeneration = 4;
    ${helper}
    invalidateComparison();
    ({ estimate: lastEstimate, snapshot: lastSnapshot, generation: calculationGeneration });
  `, {
    document: { querySelector: (selector) => selector === "#download-report" ? download : null },
    sessionStorage: { removeItem: (key) => removed.push(key) },
    summaryKey: "ewm_detailed_check_v2",
  });
  assert.equal(state.estimate, null);
  assert.equal(state.snapshot, null);
  assert.equal(state.generation, 5);
  assert.equal(download.disabled, true);
  assert.deepEqual(removed, ["ewm_detailed_check_v2"]);
});

test("changing calculator answers immediately hides the old result and prevents a stale report or assessment request", () => {
  const listeners = new Map();
  const results = { hidden: false };
  const next = { hidden: false };
  const errorBox = { hidden: true, textContent: "" };
  let invalidations = 0;
  vm.runInNewContext(
    between("const invalidateEditedInputs = () => {", 'form?.addEventListener("focusin"'),
    {
      form: { addEventListener: (event, handler) => listeners.set(event, handler) },
      results, next, errorBox,
      lastSnapshot: { postcode: "3000" },
      lastEstimate: { status: "estimate" },
      invalidateComparison: () => { invalidations += 1; },
    },
  );
  assert.equal(typeof listeners.get("input"), "function");
  assert.equal(typeof listeners.get("change"), "function");
  listeners.get("input")();
  assert.equal(invalidations, 1);
  assert.equal(results.hidden, true);
  assert.equal(next.hidden, true);
  assert.equal(errorBox.hidden, false);
  assert.match(errorBox.textContent, /compare again/i);
});

test("new attempts invalidate the previous PDF before validation and discard superseded API responses", () => {
  const block = between('form?.addEventListener("submit", async (event) => {', 'document.querySelector("#download-report")?.addEventListener');
  assert.match(block, /event\.preventDefault\(\);\s*invalidateComparison\(\);\s*results\.hidden = true;\s*next\.hidden = true;/);
  assert.equal((block.match(/if \(requestVersion !== calculationGeneration\) return;/g) || []).length, 2);
  assert.match(block, /lastSnapshot = data;\s*const requestVersion = calculationGeneration;/);
  assert.match(block, /if \(!response\.ok\) throw new Error\(/);
  assert.match(block, /lastEstimate = body;/);
  assert.match(block, /No solar estimate or PDF has been generated/);
  assert.match(block, /catch \(error\) \{\s*if \(requestVersion !== calculationGeneration\) return;\s*discardEstimateRetainingInputs\(\);/);
});


test("whole-kWh existing PV generation values pass native input validation", () => {
  const input = html.match(/<input name="existing_pv_generation_kwh"[^>]*>/)?.[0];
  assert.ok(input, "existing PV generation input exists");
  assert.equal(input.includes('min="0.1"'), true);
  assert.equal(input.includes('step="0.1"'), true);
});
