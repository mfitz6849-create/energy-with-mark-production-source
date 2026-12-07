import test from "node:test";
import assert from "node:assert/strict";
import { readOwnerCalculatorContext } from "../../../functions/owner-calculator-context.mjs";

test("owner calculator context exposes bounded customer inputs and indicative scenarios", () => {
  const result = readOwnerCalculatorContext(JSON.stringify({
    schema: "ewm-calculator-snapshot/v2",
    recorded_at: "2026-10-27T00:00:00.000Z",
    inputs: { property_type: "business", postcode: "3000", bill_total: 1200, bill_days: 30, kwh_period: 4000, tariff_type: "business-mixed", future_loads: "Workshop expansion", monthly_usage_kwh: Array.from({ length: 12 }, (_, index) => 100 + index), monthly_import_rate_aud_per_kwh: Array.from({ length: 12 }, (_, index) => 0.2 + index / 100) },
    estimate: { status: "estimate", annual_bill_aud: 14610, annual_usage_range_kwh: [48000, 48000], scenarios: [
      { name: "No change", annual_bill_aud: 14610, status: "baseline" },
      { name: "Solar option A", size_kw: 10, annual_savings_range_aud: [2500, 4000], installed_cost_range_aud: [12000, 16000], remaining_bill_range_aud: [10610, 12110] },
      { name: "Solar option B", size_kw: 15, annual_savings_range_aud: [3500, 5000], installed_cost_range_aud: [18000, 24000], remaining_bill_range_aud: [9610, 11110] },
    ] },
    customer_name: "must not be copied from the untrusted snapshot",
  }));

  assert.equal(result.inputs.property_type, "business");
  assert.equal(result.inputs.future_loads, "Workshop expansion");
  assert.equal(result.inputs.monthly_usage_kwh, undefined);
  assert.equal(result.inputs.monthly_import_rate_aud_per_kwh, undefined);
  assert.equal(result.estimate.scenarios[1].size_kw, 10);
  assert.equal(Object.hasOwn(result, "customer_name"), false);
});

test("owner context exposes bounded monthly profiles only for eligible homes", () => {
  const profile = Array.from({ length: 12 }, (_, index) => 100 + index);
  const rates = Array.from({ length: 12 }, (_, index) => 0.2 + index / 100);
  const serialized = JSON.stringify({ schema: "ewm-calculator-snapshot/v2", inputs: { property_type: "home", existing_solar: "no", postcode: "3000", monthly_usage_kwh: profile, monthly_import_rate_aud_per_kwh: rates } });
  const result = readOwnerCalculatorContext(serialized);
  assert.deepEqual(result.inputs.monthly_usage_kwh, profile);
  assert.deepEqual(result.inputs.monthly_import_rate_aud_per_kwh, rates);
});

test("malformed, oversized, unknown-version and empty snapshots fail closed", () => {
  assert.equal(readOwnerCalculatorContext("{"), null);
  assert.equal(readOwnerCalculatorContext("x".repeat(16001)), null);
  assert.equal(readOwnerCalculatorContext(JSON.stringify({ schema: "ewm-calculator-snapshot/v1", inputs: { postcode: "3000" } })), null);
  assert.equal(readOwnerCalculatorContext(JSON.stringify({ schema: "ewm-calculator-snapshot/v2", inputs: { postcode: "<script>" } })), null);
});
