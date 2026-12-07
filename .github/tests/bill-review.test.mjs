import test from "node:test";
import assert from "node:assert/strict";
import { parseBillReviewCandidates } from "../../functions/api/crm/_bill-review.js";

test("extracts only explicitly labelled bill candidates with matching evidence", () => {
  const result = parseBillReviewCandidates([
    "Retailer: Example Power",
    "Billing period: 1 October 2026 - 31 October 2026",
    "Billed days: 31",
    "Total usage: 642.8 kWh",
    "Daily supply charge: $1.12/day",
    "Peak usage rate: 32.5 cents/kWh",
    "Solar feed-in tariff: 5 cents/kWh",
    "Total amount due: $214.70",
  ].join("\n"));
  assert.equal(result.verified, false);
  assert.equal(result.arithmetic_checked, false);
  assert.equal(result.fields.retailer[0].candidate, "Example Power");
  assert.match(result.fields.total_usage_kwh[0].evidence, /642\.8 kWh/);
  assert.equal(result.fields.peak_usage_rate[0].candidate, "32.5 cents/kWh");
  assert.equal(result.fields.feed_in_tariff[0].candidate, "5 cents/kWh");
  assert.equal(result.fields.total_amount_due[0].candidate, "$214.70");
  assert.ok(result.missing_fields.includes("demand_charge"));
});

test("does not infer values from unlabeled prose", () => {
  const result = parseBillReviewCandidates("642 kWh\nThe customer pays $200 each month.\nMerchant totals are printed here.");
  assert.equal(result.candidate_count, 0);
  assert.equal(result.fields.total_usage_kwh.length, 0);
  assert.match(result.warning, /unverified text matches/i);
});

test("bounds line length and candidate volume", () => {
  const oversized = parseBillReviewCandidates(Array.from({ length: 50 }, () => "Total usage: 1 kWh " + "x".repeat(300)).join("\n"));
  assert.equal(oversized.candidate_count, 0);
  const bounded = parseBillReviewCandidates(Array.from({ length: 30 }, () => "Total usage: 1 kWh").join("\n"));
  assert.equal(bounded.fields.total_usage_kwh.length, 20);
});

test("calculates a cautious owner-review subtotal from complete labelled general-rate components", () => {
 const r=parseBillReviewCandidates(["Billed days: 30","Total usage: 500 kWh","Usage rate: 30 cents/kWh","Daily supply charge: $1.20/day","Total amount due: $200.00"].join("\n"));
 const c=r.candidate_arithmetic_check;
 assert.equal(c.status,"owner_review_candidate");
 assert.equal(c.usage_charge_candidate_aud,150);
 assert.equal(c.supply_charge_candidate_aud,36);
 assert.equal(c.component_subtotal_candidate_aud,186);
 assert.equal(c.residual_to_total_candidate_aud,14);
 assert.equal(c.verified,false);
 assert.equal(c.arithmetic_checked,false);
 assert.match(c.note,/residual may reflect/i);
});
test("does not apply peak-only rates or conflicting readings to a whole-bill subtotal", () => {
 const peak=parseBillReviewCandidates(["Billed days: 30","Total usage: 500 kWh","Peak usage rate: 30 cents/kWh","Daily supply charge: $1.20/day","Total amount due: $200.00"].join("\n"));
 assert.equal(peak.candidate_arithmetic_check.status,"not_comparable");
 const conflict=parseBillReviewCandidates(["Billed days: 30","Total usage: 500 kWh","Total usage: 700 kWh","Usage rate: 30 cents/kWh","Daily supply charge: $1.20/day","Total amount due: $200.00"].join("\n"));
 assert.equal(conflict.candidate_arithmetic_check.status,"not_comparable");
});

test("keeps time-of-use rates separate and extracts labeled solar export and generation", () => {
  const result = parseBillReviewCandidates([
    "Usage rate: 25 cents/kWh",
    "Peak usage rate: 42 cents/kWh",
    "Off-peak usage rate: 18 cents/kWh",
    "Shoulder usage rate: 29 cents/kWh",
    "Controlled load usage rate: 14 cents/kWh",
    "Solar export: 840 kWh",
    "Solar generation: 1,250 kWh",
  ].join("\n"));
  assert.equal(result.fields.usage_rate[0].candidate, "25 cents/kWh");
  assert.equal(result.fields.peak_usage_rate[0].candidate, "42 cents/kWh");
  assert.equal(result.fields.offpeak_usage_rate[0].candidate, "18 cents/kWh");
  assert.equal(result.fields.shoulder_usage_rate[0].candidate, "29 cents/kWh");
  assert.equal(result.fields.controlled_load_rate[0].candidate, "14 cents/kWh");
  assert.equal(result.fields.solar_export_kwh[0].candidate, "840");
  assert.equal(result.fields.solar_generation_kwh[0].candidate, "1,250");
  assert.ok(result.conflicting_fields.length === 0);
  assert.equal(result.verified, false);
});


test("flags incomplete bill evidence and complex meter or tariff cases without exposing identifiers", () => {
  const result = parseBillReviewCandidates([
    "NMI: 4102001234",
    "NMI: 4102005678",
    "Meter number: MTR-001",
    "Meter number: MTR-002",
    "Page 1 of 3",
    "Page 3 of 3",
    "Demand charge: $18/kW/month",
    "GST: $14.25",
    "Average daily usage history: 18.4 kWh",
  ].join("\n"));
  const codes = result.quality_flags.map(flag => flag.code);
  assert.ok(codes.includes("multiple_nmi_identifiers"));
  assert.ok(codes.includes("multiple_meter_identifiers"));
  assert.ok(codes.includes("page_sequence_incomplete"));
  assert.ok(codes.includes("complex_commercial_tariff"));
  assert.ok(codes.includes("provider_confidence_unavailable"));
  assert.equal(result.confidence_assessment.provider_score_available, false);
  assert.equal(result.confidence_assessment.status, "not_scored");
  assert.equal(result.fields.taxes[0].candidate, "$14.25");
  assert.equal(result.fields.historical_usage[0].candidate, "18.4 kWh");
  const serializedFlags = JSON.stringify(result.quality_flags);
  assert.equal(serializedFlags.includes("4102001234"), false);
  assert.equal(serializedFlags.includes("MTR-001"), false);
  assert.equal(result.verified, false);
});


test("extracts labeled equipment only as an unverified candidate and flags inconsistent bill-day counts", () => {
  const result = parseBillReviewCandidates([
    "Billing period: 2026-10-01 to 2026-10-31",
    "Billed days: 20",
    "Inverter: Example 5 kW",
    "Existing battery system: Example 10 kWh",
  ].join("\n"));
  assert.equal(result.fields.inverter[0].candidate, "Example 5 kW");
  assert.equal(result.fields.inverter[0].status, "unverified_candidate");
  assert.equal(result.fields.battery_equipment[0].candidate, "Example 10 kWh");
  assert.equal(result.fields.battery_equipment[0].status, "unverified_candidate");
  assert.ok(result.quality_flags.some(flag => flag.code === "bill_period_day_count_mismatch" && flag.severity === "hold"));
  assert.equal(result.confidence_assessment.bill_period_day_count, "mismatch");
  assert.equal(result.verified, false);
});
