import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizeCalculatorSnapshot } from "../../functions/calculator-snapshot.js";

const calculatorSource = readFileSync(new URL("../../calculator.js", import.meta.url), "utf8");

const cashflows = Array.from({ length: 11 }, (_, year) => ({
  year, bill_saving: year ? 1800 : 0, maintenance: year ? 40 : 0,
  net_cashflow: year ? 1760 : -6000, cumulative: year ? -6000 + year * 1760 : -6000,
  annual_bill_aud: year ? 2005 + year * 20 : 2005,
  bill_after_solar_aud: year ? 205 + year * 20 : 2005,
}));
const pair = [1200, 2400];
const sensitivity = [0, 0.02, 0.04].map((annual_import_tariff_growth, index) => ({ annual_import_tariff_growth, year_10_net_outcome_aud: 4000 + index * 750 }));
const incentiveProgram = {
  title: "Federal solar certificate scheme", status: "may_apply", estimate: null,
  message: "Eligibility depends on the system, postcode, installation date and prior claims.",
  source_url: "https://cer.gov.au/example",
};
const snapshot = () => ({
  schema: "ewm-detailed-calculator-input/v1",
  inputs: {
    property_type: "home", postcode: "2000", bill_total: 500, bill_days: 91,
    tariff_type: "flat", usage_timing: "mixed", existing_solar: "no", battery_status: "",
    battery_interest: "no", kwh_period: 1200, daily_supply_charge: 1.5, flat_rate: 0.3,
    peak_rate: null, offpeak_rate: null, controlled_rate: null, fit_rate: 0.05,
    battery_usable_kwh: null, battery_install_date: null, battery_quote_aud: null, future_loads: "",
  },
  estimate: {
    status: "estimate", model_version: "model-v1", annual_bill_aud: 2005,
    baseline_mode: "billed_usage", baseline_confidence: "medium",
    modeled_bill_from_usage_aud: 1900, baseline_difference_aud: -105,
    baseline_reconciliation: "Check bill and tariff assumptions.", annual_usage_range_kwh: [4800, 4820],
    scenarios: [
      { name: "No change", status: "baseline", annual_bill_aud: 2005, installed_cost_aud: 0, cashflows_10_years: Array.from({ length: 11 }, (_, year) => ({ year, bill_saving: 0, maintenance: 0, net_cashflow: 0, cumulative: 0 })) },
      { name: "Solar option A", status: "estimate", size_kw: 5, generation_range_kwh: [6000, 7000], annual_savings_range_aud: pair, remaining_bill_range_aud: [0, 805], installed_cost_range_aud: [5000, 8000], simple_payback_range_years: [2.1, 6.7], mid_annual_saving_aud: 1800, mid_generation_kwh: 6500, mid_direct_use_kwh: 2000, mid_export_kwh: 4500, mid_capex_aud: 6500, cashflows_10_years: cashflows, ten_year_sensitivity: sensitivity },
      { name: "Solar option B", status: "estimate", size_kw: 6, generation_range_kwh: [7000, 8200], annual_savings_range_aud: [1400, 2700], remaining_bill_range_aud: [0, 605], installed_cost_range_aud: [6000, 9000], simple_payback_range_years: [2.2, 6.5], mid_annual_saving_aud: 2000, mid_generation_kwh: 7500, mid_direct_use_kwh: 2200, mid_export_kwh: 5300, mid_capex_aud: 7500, cashflows_10_years: cashflows, ten_year_sensitivity: sensitivity },
    ],
    battery: { status: "not_requested", message: "No battery comparison requested." },
    resource: { annual_kwh_per_kw: 1350, year_to_year_sd_kwh_per_kw: 90, monthly_kwh_per_kw: Array(12).fill(112), tilt_degrees: 25, source: "PVGIS reference resource" },
    assumptions: {
      input_tariff_range_aud_per_kwh: [0.3, 0.3], supply_charge_range_aud_per_day: [1.5, 1.5],
      feed_in_range_aud_per_kwh: [0.05, 0.05], self_consumption_fraction_range: [0.25, 0.45],
      installed_price_adjustment: [0.8, 1.25], installed_price_reference_date: "2026-09-01",
      installed_price_includes_gst: true, federal_solar_stc_treatment: "No separate discount added.",
      state_or_local_incentives_included: false, annual_generation_degradation: 0.005,
      annual_import_tariff_increase: 0.02, annual_maintenance_allowance_fraction_of_midpoint_capex: 0.005,
      replacements_within_ten_years: "Not modelled.", roof_orientation_shade_inverter_export_and_interval_load_verified: false,
    },
  },
  incentives: {
    reviewed_on: "2026-10-25", postcode: "2000", property_type: "home",
    installation_date_for_battery_check: null, status: "official_eligibility_check_required",
    headline: "Check possible solar support", solar_stcs: incentiveProgram, battery_program: null,
    mid_scale_solar: null,
    state_and_local: { title: "State, territory and local support", status: "postcode_search_required", message: "Use the official directory.", source_url: "https://energy.gov.au/rebates" },
    pricing: { incentive_value_deducted_aud: null, solar_certificate_discount_applied: false, battery_program_discount_applied: false, state_or_local_incentive_applied: false },
  },
});

test("retains opted-in scenarios, uncertainty and official incentive guidance", () => {
  const result = sanitizeCalculatorSnapshot(snapshot(), "2026-10-25T00:00:00.000Z");
  assert.ok(result);
  assert.equal(result.schema, "ewm-calculator-snapshot/v2");
  assert.equal(result.estimate.scenarios[1].annual_savings_range_aud[0], 1200);
  assert.equal(result.estimate.scenarios[1].cashflows_10_years.length, 11);
  assert.equal(result.estimate.scenarios[1].cashflows_10_years[1].annual_bill_aud, 2025);
  assert.equal(result.estimate.scenarios[1].cashflows_10_years[1].bill_after_solar_aud, 225);
  assert.equal(result.estimate.scenarios[1].ten_year_sensitivity.length, 3);
  assert.equal(result.estimate.scenarios[1].ten_year_sensitivity[2].annual_import_tariff_growth, 0.04);
  assert.equal(result.estimate.resource.year_to_year_sd_kwh_per_kw, 90);
  assert.deepEqual(result.estimate.annual_usage_range_kwh, [4800, 4820]);
  assert.equal(result.incentives.solar_stcs.source_url, "https://cer.gov.au/example");
  assert.equal(result.incentives.mid_scale_solar, null);
  assert.equal(JSON.stringify(result).includes("hostile_extra"), false);
});

test("scenario comparisons expose the modeled year-10 cumulative outcome in browser and PDF", () => {
  assert.ok(calculatorSource.includes('"10-year net outcome"'));
  assert.ok(calculatorSource.includes('"Annual bill after solar"'));
  assert.ok(calculatorSource.includes('"Annual bill saving"'));
  assert.ok(calculatorSource.includes('"Indicative net upfront cost"'));
  assert.ok(calculatorSource.includes("range(scenario.remaining_bill_range_aud)"));
  assert.ok(calculatorSource.includes("range(scenario.installed_cost_range_aud)"));
  assert.ok(calculatorSource.includes('money(scenario.annual_bill_aud), "—", "—", "—", "—", tenYearOutcome'));
  assert.ok(calculatorSource.includes("scenario.cashflows_10_years?.at(-1)?.cumulative"));
  assert.ok(calculatorSource.includes('"10-year net outcome"], optionRows'));
  assert.ok(calculatorSource.includes("unknown replacements, finance and tax are excluded"));
  assert.ok(calculatorSource.includes('"Ten-year investment sensitivity"'));
  assert.ok(calculatorSource.includes('"Bill after solar"'));
  assert.ok(calculatorSource.includes("annual_import_tariff_growth"));
  assert.ok(calculatorSource.includes('"Option A bill"'));
  assert.ok(calculatorSource.includes('"Option B bill"'));
  assert.ok(calculatorSource.includes('"Option A cumulative"'));
  assert.ok(calculatorSource.includes('"Option B cumulative"'));
  assert.ok(calculatorSource.includes("money(a.cumulative || 0), money(b.cumulative || 0)"));
});

test("preserves an opted-in battery's incremental cashflow and sensitivity", () => {
  const value = snapshot();
  value.estimate.battery = {
    status: "indicative_energy_comparison", message: "Battery replacement is not modelled.",
    usable_capacity_kwh: 10, reference_solar_size_kw: 5, installed_cost_aud: 5000,
    round_trip_efficiency_assumption: 0.9, maximum_equivalent_full_cycles_per_year_assumption: 250,
    incremental_annual_savings_range_aud: [200, 400], incremental_annual_savings_mid_aud: 300,
    simple_incremental_payback_years: [12.5, 25], potential_stcs: null,
    incremental_cashflows_10_years: Array.from({ length: 11 }, (_, year) => ({
      year, capital_cost_aud: year ? 0 : 5000, bill_saving_aud: year ? 300 : 0,
      net_cashflow_aud: year ? 300 : -5000, cumulative_aud: year ? -5000 + year * 300 : -5000,
    })),
    incremental_ten_year_sensitivity: [0, 0.02, 0.04].map((annual_import_tariff_growth, index) => ({
      annual_import_tariff_growth, year_10_incremental_outcome_before_unmodelled_battery_costs_aud: -2000 + index * 500,
    })),
  };
  const result = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
  assert.ok(result);
  assert.equal(result.estimate.battery.incremental_cashflows_10_years[0].capital_cost_aud, 5000);
  assert.equal(result.estimate.battery.incremental_ten_year_sensitivity[2].annual_import_tariff_growth, 0.04);
  value.estimate.battery.incremental_cashflows_10_years[0].capital_cost_aud = 1000000;
  assert.equal(sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z"), null);
});

test("retains safe mid-scale guidance for business snapshots and rejects malformed source rows", () => {
  const value = snapshot();
  value.inputs.property_type = "business";
  value.incentives.property_type = "business";
  value.incentives.mid_scale_solar = {
    title: "Mid-scale solar", status: "check_project_capacity_and_transition_rules", estimate: null,
    message: "For eligible 100 kW to 1 MW projects, check the Clean Energy Regulator rules.",
    source_url: "https://cer.gov.au/mid-scale-solar",
  };
  const result = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
  assert.ok(result);
  assert.equal(result.incentives.mid_scale_solar.source_url, "https://cer.gov.au/mid-scale-solar");
  assert.equal(result.incentives.mid_scale_solar.estimate, null);
  value.incentives.mid_scale_solar.source_url = "javascript:alert(1)";
  assert.equal(sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z"), null);
});

test("never stores detailed monthly customer profiles in a named CRM snapshot", () => {
  const value = snapshot();
  value.inputs.monthly_usage_kwh = Array.from({ length: 12 }, (_, index) => 100 + index);
  value.inputs.monthly_import_rate_aud_per_kwh = Array.from({ length: 12 }, (_, index) => 0.2 + index / 100);
  let result = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
  assert.ok(result);
  assert.equal(result.inputs.monthly_usage_kwh, null);
  assert.equal(result.inputs.monthly_import_rate_aud_per_kwh, null);
  assert.equal(JSON.stringify(result).includes("monthly_usage_kwh\":[100"), false);
  // A personal assessment request preserves the aggregate current bill and
  // source-backed estimates, without disclosing 12-month customer readings.
  assert.equal(result.inputs.bill_total, 500);
  assert.ok(calculatorSource.includes("inputs: data,"));
  assert.ok(calculatorSource.includes("lastReportInput = {"));
  assert.ok(calculatorSource.includes("monthly_usage_kwh: [...monthlyUsageProfile]"));
  for (const propertyType of ["home", "business", "farm", "community"]) {
    value.inputs.property_type = propertyType;
    value.inputs.existing_solar = "yes";
    // The server strips attempted profile injection even when the inputs
    // are malformed or a customer has an existing PV installation.
    value.inputs.monthly_usage_kwh = Array(11).fill(100);
    value.inputs.monthly_import_rate_aud_per_kwh = Array(12).fill(10000);
    result = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
    assert.ok(result, propertyType + " should not be rejected for private profile fields");
    assert.equal(result.inputs.monthly_usage_kwh, null);
    assert.equal(result.inputs.monthly_import_rate_aud_per_kwh, null);
  }
});

test("strips unrecognized keys and rejects malformed scenario data", () => {
  const value = snapshot();
  value.secret = "hostile_extra";
  value.estimate.customer_supplied_override = "hostile_extra";
  let result = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
  assert.ok(result);
  assert.equal(JSON.stringify(result).includes("hostile_extra"), false);
  value.estimate.scenarios[1].annual_savings_range_aud = ["untrusted", 1000000000];
  assert.equal(sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z"), null);
});

test("preserves bounded existing-PV readings for opted-in assessments and excludes unrelated values", () => {
  const value = snapshot();
  value.inputs.existing_solar = "yes";
  value.inputs.existing_pv_size_kw = "6.6";
  value.inputs.existing_pv_generation_kwh = "8200";
  value.inputs.existing_pv_export_kwh = "4100";
  const result = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
  assert.ok(result);
  assert.deepEqual(
    [result.inputs.existing_pv_size_kw, result.inputs.existing_pv_generation_kwh, result.inputs.existing_pv_export_kwh],
    [6.6, 8200, 4100],
  );
  assert.ok(calculatorSource.includes("Reported annual PV generation"));
  assert.ok(calculatorSource.includes("Reported annual solar exports"));

  value.inputs.existing_pv_export_kwh = "8201";
  assert.equal(sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z"), null);
  value.inputs.existing_pv_export_kwh = "4100";
  value.inputs.existing_pv_generation_kwh = "200001";
  assert.equal(sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z"), null);

  for (const status of ["no", "unsure"]) {
    value.inputs.existing_solar = status;
    value.inputs.existing_pv_generation_kwh = "8200";
    const withoutSolar = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
    assert.ok(withoutSolar);
    assert.equal(withoutSolar.inputs.existing_pv_size_kw, null);
    assert.equal(withoutSolar.inputs.existing_pv_generation_kwh, null);
    assert.equal(withoutSolar.inputs.existing_pv_export_kwh, null);
  }

  value.inputs.existing_solar = "yes";
  value.inputs.existing_pv_size_kw = null;
  value.inputs.existing_pv_generation_kwh = null;
  value.inputs.existing_pv_export_kwh = null;
  const incomplete = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
  assert.ok(incomplete);
  assert.equal(incomplete.inputs.existing_pv_generation_kwh, null);
});

test("supports opted-in intake where the model returns limited results and guidance remains available", () => {
  const value = snapshot();
  value.estimate = null;
  const result = sanitizeCalculatorSnapshot(value, "2026-10-25T00:00:00.000Z");
  assert.ok(result);
  assert.equal(result.estimate, null);
  assert.equal(result.incentives.status, "official_eligibility_check_required");
});


