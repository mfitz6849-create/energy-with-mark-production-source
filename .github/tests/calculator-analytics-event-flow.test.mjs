import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const calculatorSource = readFileSync(new URL("../../calculator.js", import.meta.url), "utf8");
const analyticsSource = readFileSync(new URL("../../functions/api/analytics.ts", import.meta.url), "utf8");

function eventSet(source, name) {
  const match = source.match(new RegExp("const " + name + " = new Set\\(\\[([\\s\\S]*?)\\]\\);"));
  assert.ok(match, "missing event set: " + name);
  return new Set([...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]));
}

const clientEvents = eventSet(calculatorSource, "eventNames");
const apiEvents = eventSet(analyticsSource, "allowedEvents");
const emittedEvents = [...calculatorSource.matchAll(/\btrack\(["']([^"']+)["']\)/g)]
  .map((item) => item[1]);

test("literal detailed-calculator events pass the browser event allowlist", () => {
  assert.ok(emittedEvents.length > 0, "No literal analytics events were found.");
  for (const name of emittedEvents) {
    assert.ok(clientEvents.has(name), name + " is silently discarded by calculator.js");
  }
});

test("every browser event is accepted by the same-origin analytics API", () => {
  for (const name of clientEvents) {
    assert.ok(apiEvents.has(name), name + " is not accepted by /api/analytics");
  }
});
