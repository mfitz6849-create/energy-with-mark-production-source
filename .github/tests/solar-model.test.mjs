import test from "node:test";
import assert from "node:assert/strict";
import { annualiseBill, buildQuickEstimate, monthlyGenerationRange, SOLAR_MODEL_VERSION } from "../../functions/solar-model.ts";

const resource = {
  annual_kwh_per_kw: 1350,
  year_to_year_sd_kwh_per_kw: 90,
  monthly_kwh_per_kw: Array(12).fill(112),
  tilt_degrees: 25,
  source: "synthetic test resource",
};
const benchmark = {
  city: "Sydney", latitude: -33.8688, longitude: 151.2093,
  six_kw_aud: 5710, ten_kw_aud: 8710,
};
const input = (existing_solar = "no") => ({
  property_type: "home", postcode: "2000", bill: 600,
  billing_frequency: "quarterly", usage_timing: "mixed", existing_solar,
});

test("quarterly bills annualise using the model's stated bill period", () => {
  assert.equal(annualiseBill(input()), 2400);
});

test("a non-solar property receives finite, ordered preliminary estimate ranges", () => {
  const result = buildQuickEstimate(input(), resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.model_version, SOLAR_MODEL_VERSION);
  for (const range of [result.annual_consumption_range_kwh, result.solar_self_consumption_range_kwh, result.solar_generation_range_kwh,
    result.system_size_range_kw, result.annual_savings_range_aud, result.remaining_bill_range_aud,
    result.installed_price_range_aud]) {
    assert.equal(range.length, 2);
    assert.ok(range.every(Number.isFinite));
    assert.ok(range[0] >= 0 && range[0] <= range[1]);
  }
  assert.ok(result.annual_savings_range_aud[1] <= result.annual_bill_aud);
  assert.ok(result.solar_self_consumption_range_kwh[1] <= result.annual_consumption_range_kwh[1]);
  assert.equal(result.resource.source, "synthetic test resource");
  assert.equal(result.monthly_generation_ranges_kwh.option_a.length, 12);
  assert.equal(result.monthly_generation_ranges_kwh.option_b[0].month, "Jan");
  assert.equal(result.assumptions.monthly_load_profile_assumption, "annual_use_evenly_distributed_by_month");
});

test("shared monthly solar profile uses PVGIS month variation and rejects incomplete resources", () => {
  const varied = { ...resource, monthly_kwh_per_kw: [70, 78, 95, 108, 120, 125, 130, 128, 115, 102, 88, 74] };
  const profile = monthlyGenerationRange(5, varied, 0.9, 1.1);
  assert.equal(profile.length, 12);
  assert.equal(profile[0].month, "Jan");
  assert.ok(profile[5].high_kwh > profile[0].high_kwh);
  assert.ok(profile.every((row) => row.low_kwh <= row.high_kwh));
  assert.deepEqual(monthlyGenerationRange(5, { ...varied, monthly_kwh_per_kw: [100] }), []);
});

test("existing solar requires verified current-system readings and never falls back to a new-system estimate", () => {
  const result = buildQuickEstimate(input("yes"), resource, benchmark);
  assert.equal(result.status, "limited");
  assert.match(result.message, /existing-solar upgrade comparison/i);
  assert.match(result.message, /generation.*exports/i);
  assert.equal("system_size_range_kw" in result, false);
  assert.equal("annual_savings_range_aud" in result, false);
});

test("existing solar produces only an incremental range from current generation and export data", () => {
  const result = buildQuickEstimate({
    ...input("yes"), existing_pv_size_kw: 5, existing_pv_generation_kwh: 6500, existing_pv_export_kwh: 3200,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.existing_pv_comparison, true);
  assert.deepEqual(result.existing_pv_size_kw, 5);
  assert.ok(result.system_size_range_kw[0] >= 3);
  assert.ok(result.total_system_size_range_kw[0] > result.existing_pv_size_kw);
  assert.ok(result.solar_generation_range_kwh[1] >= result.solar_generation_range_kwh[0]);
  assert.ok(result.solar_self_consumption_range_kwh[1] <= result.annual_consumption_range_kwh[1]);
  assert.ok(result.annual_savings_range_aud[1] <= result.annual_bill_aud);
  assert.equal(result.assumptions.incremental_pv_only, true);
  assert.equal(result.assumptions.roof_orientation_shade_inverter_export_limits_and_interval_load_verified, false);
});

test("a 7 kW existing system can receive the supported minimum incremental comparison", () => {
  const result = buildQuickEstimate({
    ...input("yes"), existing_pv_size_kw: 7, existing_pv_generation_kwh: 10_000, existing_pv_export_kwh: 3_500,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.deepEqual(result.system_size_range_kw, [3, 3]);
  assert.deepEqual(result.total_system_size_range_kw, [10, 10]);
  assert.equal(result.assumptions.incremental_pv_only, true);
});

test("existing solar rejects impossible or inconsistent inverter and export readings", () => {
  const result = buildQuickEstimate({
    ...input("yes"), existing_pv_size_kw: 5, existing_pv_generation_kwh: 6500, existing_pv_export_kwh: 7000,
  }, resource, benchmark);
  assert.equal(result.status, "limited");
  assert.match(result.message, /incomplete or inconsistent/i);
  assert.equal("system_size_range_kw" in result, false);
});

test("uncertain existing-solar status fails closed with a useful next step", () => {
  const result = buildQuickEstimate(input("unsure"), resource, benchmark);
  assert.equal(result.status, "limited");
  assert.match(result.message, /not sure/i);
  assert.equal("installed_price_range_aud" in result, false);
});

test("specific non-home sectors receive relevant next steps without household estimates", () => {
  const value = { ...input(), property_type: "business", property_sector: "manufacturing" };
  const result = buildQuickEstimate(value, resource, benchmark);
  assert.equal(result.status, "limited");
  assert.match(result.message, /production schedules, interval demand/i);
  assert.equal("annual_savings_range_aud" in result, false);
});

test("a non-residential sector cannot be estimated with the standard-home category", () => {
  const result = buildQuickEstimate({ ...input(), property_sector: "farm_rural" }, resource, benchmark);
  assert.equal(result.status, "limited");
  assert.match(result.message, /does not match a standard home/i);
  assert.equal("system_size_range_kw" in result, false);
});

test("bills covered by the minimum assumed supply charge do not produce a solar size or price", () => {
  for (const bill of [1, 100]) {
    const result = buildQuickEstimate({ ...input(), bill }, resource, benchmark);
    assert.equal(result.status, "limited");
    assert.match(result.message, /supply charge/i);
    assert.equal("system_size_range_kw" in result, false);
    assert.equal("annual_savings_range_aud" in result, false);
    assert.equal("installed_price_range_aud" in result, false);
  }
});

test("non-home sites with existing solar never enter the residential upgrade model", () => {
  for (const property_type of ["apartment", "business", "farm", "community", "other"]) {
    const result = buildQuickEstimate({
      ...input("yes"),
      property_type,
      existing_pv_size_kw: 5,
      existing_pv_generation_kwh: 6500,
      existing_pv_export_kwh: 3200,
    }, resource, benchmark);
    assert.equal(result.status, "limited", property_type);
    assert.equal("system_size_range_kw" in result, false);
    assert.equal("annual_savings_range_aud" in result, false);
    assert.equal("installed_price_range_aud" in result, false);
  }
});

test("non-home property types do not receive residential savings or price estimates", () => {
  for (const property_type of ["apartment", "business", "farm", "community"]) {
    const result = buildQuickEstimate({ ...input(), property_type }, resource, benchmark);
    assert.equal(result.status, "limited", property_type);
    assert.match(result.message, /site-specific/i);
    assert.equal("system_size_range_kw" in result, false);
    assert.equal("annual_savings_range_aud" in result, false);
    assert.equal("installed_price_range_aud" in result, false);
  }
});



