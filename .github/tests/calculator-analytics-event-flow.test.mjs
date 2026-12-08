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

test("optional reporting isolates synchronous exceptions and rejected promises", async () => {
  const {runInNewContext}=await import("node:vm");
  const start=calculatorSource.indexOf("const reportSafely =");
  const end=calculatorSource.indexOf("const money =",start);
  assert.ok(start>=0&&end>start);
  const observed=[];
  const ctx={eventNames:clientEvents,window:{EWMAnalytics:{trackAction(name){observed.push(name);throw Error("reporting failure")}}},fetch(){observed.push("analytics");return Promise.reject(Error("network failure"))}};
  const run=runInNewContext(calculatorSource.slice(start,end)+"; ({track,reportSafely})",ctx);
  assert.doesNotThrow(()=>run.track("detailed_calculator_complete"));
  assert.doesNotThrow(()=>run.track("calculator_pdf_download"));
  assert.doesNotThrow(()=>run.reportSafely(()=>{throw Error("optional integration")}));
  run.reportSafely(()=>Promise.reject(Error("optional async integration")));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(observed,["calculator_result","analytics","pdf_generated","analytics"]);
  run.track("not_an_approved_event");
  assert.equal(observed.length,4);
  ctx.fetch=()=>{throw Error("synchronous fetch failure")};
  assert.doesNotThrow(()=>run.track("detailed_calculator_error"));
});
test("assessment and bill receipt reporting cannot throw into transaction recovery",()=>{
  assert.ok(calculatorSource.includes('reportSafely(() => window.EWMAnalytics?.trackEnquiryCreated?.("assessment", body.reference))'));
  assert.ok(calculatorSource.includes('reportSafely(() => window.EWMAnalytics?.trackAction?.("bill_upload_complete"))'));
  assert.ok(calculatorSource.indexOf("savedReference = body.reference;")<calculatorSource.indexOf('reportSafely(() => window.EWMAnalytics?.trackEnquiryCreated'));
});
