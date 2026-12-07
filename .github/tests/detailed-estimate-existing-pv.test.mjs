import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../../functions/api/detailed-estimate.ts";

const endpoint = "https://example.test/api/detailed-estimate";

function request(body, origin = "https://example.test") {
  return new Request(endpoint, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function input(overrides = {}) {
  return {
    property_type: "home",
    postcode: "3000",
    bill_total: 600,
    bill_days: 90,
    kwh_period: 1300,
    tariff_type: "flat",
    daily_supply_charge: 1.4,
    flat_rate: 0.30,
    fit_rate: 0.06,
    usage_timing: "mixed",
    existing_solar: "yes",
    existing_pv_size_kw: 1.5,
    existing_pv_generation_kwh: 4000,
    existing_pv_export_kwh: 1800,
    battery_interest: "no",
    ...overrides,
  };
}

test("detailed estimate route produces an incremental existing-PV estimate from synthetic data", async () => {
  globalThis.__ewmSolarFetchCount = 0;
  const response = await onRequestPost({ request: request(input()) });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.status, "estimate");
  assert.equal(result.model_version, "ewm-existing-pv-incremental-pvgis-2026-10-28-v10");
  assert.equal(result.assumptions.existing_pv_size_kw, 1.5);
  assert.ok(result.scenarios[1].size_kw >= 3);
  assert.ok(result.scenarios[1].total_system_size_kw > result.scenarios[1].size_kw);
  assert.equal(globalThis.__ewmSolarFetchCount, 1);
});

test("route returns limited before requesting solar data when existing-system readings are incomplete", async () => {
  globalThis.__ewmSolarFetchCount = 0;
  const response = await onRequestPost({ request: request(input({ existing_pv_export_kwh: null })) });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.status, "limited");
  assert.equal(globalThis.__ewmSolarFetchCount, 0);
});

test("route rejects inconsistent exports and cross-origin submission without solar calls", async () => {
  globalThis.__ewmSolarFetchCount = 0;
  const inconsistent = await onRequestPost({ request: request(input({ existing_pv_export_kwh: 4500 })) });
  assert.equal(inconsistent.status, 400);
  const crossOrigin = await onRequestPost({ request: request(input(), "https://attacker.test") });
  assert.equal(crossOrigin.status, 403);
  assert.equal(globalThis.__ewmSolarFetchCount, 0);
});

test("route accepts a complete 12-month home grid-import profile and uses its annual total", async () => {
  globalThis.__ewmSolarFetchCount = 0;
  const monthly_usage_kwh = [150, 145, 140, 120, 105, 95, 100, 110, 125, 140, 150, 160];
  const response = await onRequestPost({ request: request(input({
    existing_solar: "no", existing_pv_size_kw: null, existing_pv_generation_kwh: null, existing_pv_export_kwh: null,
    monthly_usage_kwh,
  })) });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.status, "estimate");
  assert.equal(result.assumptions.monthly_load_profile_assumption, "customer_entered_monthly_grid_import_profile");
  assert.equal(result.annual_usage_range_kwh[0], monthly_usage_kwh.reduce((sum, value) => sum + value, 0));
  assert.equal(globalThis.__ewmSolarFetchCount, 1);
});

test("route rejects incomplete monthly profiles and apartment profiles before solar lookup", async () => {
  globalThis.__ewmSolarFetchCount = 0;
  const incomplete = await onRequestPost({ request: request(input({
    existing_solar: "no", existing_pv_size_kw: null, existing_pv_generation_kwh: null, existing_pv_export_kwh: null,
    monthly_usage_kwh: [100, 100, 100],
  })) });
  const wrongSite = await onRequestPost({ request: request(input({
    property_type: "apartment", existing_solar: "no", monthly_usage_kwh: Array(12).fill(150),
  })) });
  const seasonalRatesOnExistingSolarHome = await onRequestPost({ request: request(input({
    monthly_usage_kwh: Array(12).fill(150), monthly_import_rate_aud_per_kwh: Array(12).fill(0.3),
  })) });
  assert.equal(incomplete.status, 400);
  assert.equal(wrongSite.status, 400);
  assert.equal(seasonalRatesOnExistingSolarHome.status, 400);
  assert.equal(globalThis.__ewmSolarFetchCount, 0);
});

test("route accepts residual monthly grid imports for an existing-solar home", async () => {
  globalThis.__ewmSolarFetchCount = 0;
  const monthlyUsage = [80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190];
  const response = await onRequestPost({ request: request(input({ monthly_usage_kwh: monthlyUsage })) });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.status, "estimate");
  assert.equal(result.model_version, "ewm-existing-pv-incremental-pvgis-2026-10-28-v10");
  assert.equal(result.assumptions.monthly_load_profile_assumption, "customer_entered_monthly_grid_import_profile");
  assert.ok(result.annual_usage_range_kwh[0] >= monthlyUsage.reduce((sum, value) => sum + value, 0));
  assert.equal(globalThis.__ewmSolarFetchCount, 1);
});

test("commercial monthly usage and rates produce only a baseline reconciliation", async () => {
  const monthlyUsage = [100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320];
  const monthlyRates = [0.2, 0.21, 0.22, 0.23, 0.24, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3, 0.31];
  const response = await onRequestPost({ request: request(input({
    property_type: "business", existing_solar: "no", existing_pv_size_kw: null,
    existing_pv_generation_kwh: null, existing_pv_export_kwh: null,
    monthly_usage_kwh: monthlyUsage, monthly_import_rate_aud_per_kwh: monthlyRates,
  })) });
  const result = await response.json();
  const expectedEnergyCharge = monthlyUsage.reduce((sum, value, index) => sum + value * monthlyRates[index], 0);
  assert.equal(response.status, 200);
  assert.equal(result.status, "limited");
  assert.equal(result.baseline_only, true);
  assert.equal(result.model_version, "ewm-commercial-bill-baseline-2026-10-28-v2");
  assert.equal(result.modeled_bill_from_usage_aud, Math.round(expectedEnergyCharge + 1.4 * 365.25));
  assert.equal(result.annual_usage_range_kwh[0], monthlyUsage.reduce((sum, value) => sum + value, 0));
  assert.equal(result.assumptions.energy_charge_method, "sum_of_monthly_kwh_times_matching_effective_rate");
  assert.equal(result.scenarios, undefined);
});

test("route converts entered TOU percentage shares and returns the blended rate", async () => {
  const response = await onRequestPost({ request: request(input({
    existing_solar: "no", existing_pv_size_kw: null, existing_pv_generation_kwh: null, existing_pv_export_kwh: null,
    tariff_type: "tou", flat_rate: null, peak_rate: 0.4, offpeak_rate: 0.2, peak_usage_share_percent: 25,
  })) });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.status, "estimate");
  assert.deepEqual(result.assumptions.input_tariff_range_aud_per_kwh, [0.25, 0.25]);
});

test("route carries controlled-load and demand inputs into the conservative model", async () => {
  const controlled = await onRequestPost({ request: request(input({
    tariff_type: "controlled-load", flat_rate: 0.3, controlled_rate: 0.12, controlled_usage_share_percent: 30,
  })) });
  const controlledResult = await controlled.json();
  assert.equal(controlled.status, 200);
  assert.equal(controlledResult.status, "estimate");
  assert.deepEqual(controlledResult.assumptions.input_tariff_range_aud_per_kwh, [0.246, 0.246]);

  const demand = await onRequestPost({ request: request(input({
    tariff_type: "demand", flat_rate: 0.3, demand_charge_aud_per_kw: 4, demand_period: "month", peak_demand_kw: 4,
  })) });
  const demandResult = await demand.json();
  assert.equal(demand.status, 200);
  assert.equal(demandResult.status, "estimate");
  assert.equal(demandResult.assumptions.demand_charge_annualized_aud, 192);
  assert.equal(demandResult.assumptions.demand_charge_savings_modeled, false);
});

test("route rejects invalid tariff percentages", async () => {
  const invalid = await onRequestPost({ request: request(input({ peak_usage_share_percent: 101 })) });
  assert.equal(invalid.status, 400);
});

test("route validates replacement amount and year as a pair before requesting solar data", async () => {
  globalThis.__ewmSolarFetchCount = 0;
  const incomplete = await onRequestPost({ request: request(input({ solar_replacement_cost_aud: 1200 })) });
  assert.equal(incomplete.status, 400);
  const decimalYear = await onRequestPost({ request: request(input({ battery_replacement_cost_aud: 3000, battery_replacement_year: 2.5 })) });
  assert.equal(decimalYear.status, 400);
  assert.equal(globalThis.__ewmSolarFetchCount, 0);
});
