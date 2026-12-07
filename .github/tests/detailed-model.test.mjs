import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { buildDetailedComparison } from "../../functions/detailed-model.ts";
import { validateIntervalProfile } from "../../functions/interval-battery-dispatch.ts";

const input = {
  property_type: "home", postcode: "2000", bill_total: 500, bill_days: 91, kwh_period: 1200,
  tariff_type: "flat", daily_supply_charge: 1.5, flat_rate: 0.3, peak_rate: null,
  offpeak_rate: null, controlled_rate: null, peak_usage_share: null, controlled_usage_share: null,
  demand_charge_aud_per_kw: null, demand_period: null, peak_demand_kw: null,
  fit_rate: 0.05, usage_timing: "daytime",
  existing_solar: "no", battery_status: "no", battery_interest: "no", battery_usable_kwh: null,
  battery_install_date: null, battery_quote_aud: null,
};
const resource = {
  annual_kwh_per_kw: 1350, year_to_year_sd_kwh_per_kw: 90,
  monthly_kwh_per_kw: Array(12).fill(112), tilt_degrees: 25, source: "synthetic test resource",
};
const benchmark = { city: "Sydney", six_kw_aud: 12000, ten_kw_aud: 18000 };

test("10-year bill paths preserve supply charges and expose tariff sensitivity", () => {
  const result = buildDetailedComparison(input, resource, benchmark);
  assert.equal(result.status, "estimate");
  const baseline = result.scenarios[0].cashflows_10_years;
  const option = result.scenarios[1];
  assert.equal(option.cashflows_10_years.length, 11);
  assert.equal(option.monthly_generation_range_kwh.length, 12);
  assert.equal(option.monthly_generation_range_kwh[0].month, "Jan");
  assert.equal(Math.round(option.monthly_energy_flow_midpoint.reduce((sum, month) => sum + month.direct_use_kwh, 0)), option.mid_direct_use_kwh);
  assert.equal(Math.round(option.monthly_energy_flow_midpoint.reduce((sum, month) => sum + month.export_kwh, 0)), option.mid_export_kwh);
  assert.equal(result.assumptions.monthly_load_profile_assumption, "annual_use_evenly_distributed_by_month");
  assert.ok(baseline[10].annual_bill_aud > baseline[0].annual_bill_aud);
  assert.ok(option.cashflows_10_years[10].annual_bill_aud >= option.cashflows_10_years[10].bill_after_solar_aud);
  assert.ok(option.cashflows_10_years.every(row => row.bill_after_solar_aud >= 548));
  assert.deepEqual(option.ten_year_sensitivity.map(row => row.annual_import_tariff_growth), [0, 0.02, 0.04]);
  assert.ok(option.ten_year_sensitivity[0].year_10_net_outcome_aud <= option.ten_year_sensitivity[1].year_10_net_outcome_aud);
  assert.ok(option.ten_year_sensitivity[1].year_10_net_outcome_aud <= option.ten_year_sensitivity[2].year_10_net_outcome_aud);
  assert.equal(option.investment_sensitivity.length, 12);
  const tariffCases = option.investment_sensitivity.filter(row => row.dimension === "import_tariff_growth");
  const selfUseCases = option.investment_sensitivity.filter(row => row.dimension === "self_consumption");
  const maintenanceCases = option.investment_sensitivity.filter(row => row.dimension === "annual_maintenance_rate");
  const feedInCases = option.investment_sensitivity.filter(row => row.dimension === "annual_feed_in_tariff_change");
  assert.deepEqual(tariffCases.map(row => row.assumption_value), [0, 0.02, 0.04]);
  assert.deepEqual(selfUseCases.map(row => row.assumption_value), [-0.1, 0, 0.1]);
  assert.deepEqual(maintenanceCases.map(row => row.assumption_value), [0, 0.005, 0.01]);
  assert.deepEqual(feedInCases.map(row => row.assumption_value), [0, -0.02, -0.04]);
  assert.ok(selfUseCases[0].year_10_net_outcome_aud <= selfUseCases[1].year_10_net_outcome_aud);
  assert.ok(selfUseCases[1].year_10_net_outcome_aud <= selfUseCases[2].year_10_net_outcome_aud);
  assert.ok(maintenanceCases[0].year_10_net_outcome_aud >= maintenanceCases[1].year_10_net_outcome_aud);
  assert.ok(maintenanceCases[1].year_10_net_outcome_aud >= maintenanceCases[2].year_10_net_outcome_aud);
  assert.ok(feedInCases[0].year_10_net_outcome_aud >= feedInCases[1].year_10_net_outcome_aud);
  assert.ok(feedInCases[1].year_10_net_outcome_aud >= feedInCases[2].year_10_net_outcome_aud);
});

test("seasonal production is matched against the explicit even-month usage assumption", () => {
  const seasonalResource = {
    ...resource,
    annual_kwh_per_kw: 1620,
    monthly_kwh_per_kw: [220, 200, 170, 130, 90, 70, 70, 85, 110, 140, 180, 155],
  };
  const result = buildDetailedComparison(input, seasonalResource, benchmark);
  const option = result.scenarios[1];
  const direct = option.monthly_energy_flow_midpoint.reduce((sum, month) => sum + month.direct_use_kwh, 0);
  assert.ok(option.monthly_energy_flow_midpoint[0].generation_kwh > option.monthly_energy_flow_midpoint[5].generation_kwh);
  assert.equal(Math.round(direct), option.mid_direct_use_kwh);
  assert.ok(direct < option.mid_generation_kwh * 0.88, "monthly load caps should prevent an annual-only self-use assumption in high-production months");
});


test("customer-entered 12-month usage matches solar output to each month", () => {
  const monthlyUsageKwh = [180, 160, 150, 120, 100, 90, 95, 105, 120, 145, 165, 170];
  const result = buildDetailedComparison({ ...input, monthly_usage_kwh: monthlyUsageKwh }, {
    ...resource,
    monthly_kwh_per_kw: [220, 200, 170, 130, 90, 70, 70, 85, 110, 140, 180, 155],
  }, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.assumptions.monthly_load_profile_assumption, "customer_entered_monthly_grid_import_profile");
  assert.equal(result.model_version, "ewm-detailed-pvgis-monthly-seasonal-tariff-2026-10-28-v10");
  assert.equal(result.annual_usage_range_kwh[0], monthlyUsageKwh.reduce((sum, value) => sum + value, 0));
  const option = result.scenarios[1];
  for (const [index, month] of option.monthly_energy_flow_midpoint.entries()) {
    assert.ok(month.direct_use_kwh <= monthlyUsageKwh[index], `${month.month} direct use exceeded entered monthly grid import`);
  }
  assert.ok(option.monthly_energy_flow_midpoint[0].direct_use_kwh > option.monthly_energy_flow_midpoint[5].direct_use_kwh);
});


test("monthly grid-import profiles conservatively cap existing-solar incremental self-use", () => {
  const monthlyUsageKwh = [80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190];
  const result = buildDetailedComparison({
    ...input,
    existing_solar: "yes",
    existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 4200,
    existing_pv_export_kwh: 1800,
    monthly_usage_kwh: monthlyUsageKwh,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.model_version, "ewm-existing-pv-incremental-pvgis-2026-10-28-v10");
  assert.equal(result.assumptions.monthly_load_profile_assumption, "customer_entered_monthly_grid_import_profile");
  for (const [index, month] of result.scenarios[1].monthly_energy_flow_midpoint.entries()) {
    assert.ok(month.direct_use_kwh <= monthlyUsageKwh[index], `${month.month} incremental self-use exceeded residual grid imports`);
  }
});

test("commercial monthly profiles reconcile each month's usage charge and stay baseline-only", () => {
  const monthlyUsageKwh = [100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320];
  const monthlyRates = [0.2, 0.21, 0.22, 0.23, 0.24, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3, 0.31];
  const result = buildDetailedComparison({
    ...input,
    property_type: "business",
    monthly_usage_kwh: monthlyUsageKwh,
    monthly_import_rate_aud_per_kwh: monthlyRates,
  }, resource, benchmark);
  const energyCharge = monthlyUsageKwh.reduce((sum, value, index) => sum + value * monthlyRates[index], 0);
  const expected = Math.round(energyCharge + 1.5 * 365.25);
  assert.equal(result.status, "limited");
  assert.equal(result.baseline_only, true);
  assert.equal(result.model_version, "ewm-commercial-bill-baseline-2026-10-28-v2");
  assert.equal(result.annual_usage_range_kwh[0], monthlyUsageKwh.reduce((sum, value) => sum + value, 0));
  assert.equal(result.modeled_bill_from_usage_aud, expected);
  assert.equal(result.assumptions.energy_charge_method, "sum_of_monthly_kwh_times_matching_effective_rate");
  assert.equal(result.scenarios, undefined);
  assert.equal(result.solar_size_kw, undefined);
  assert.equal(result.payback_years, undefined);
});

test("new-solar battery value cannot move seasonal summer exports into winter imports", () => {
  const solarPeaksInOneMonth = {
    annual_kwh_per_kw: 200,
    year_to_year_sd_kwh_per_kw: 0,
    monthly_kwh_per_kw: [200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    tilt_degrees: 25,
    source: "synthetic seasonal mismatch",
  };
  const monthlyUsage = [0, ...Array(11).fill(500)];
  const result = buildDetailedComparison({
    ...input,
    kwh_period: null,
    monthly_usage_kwh: monthlyUsage,
    bill_total: 1000,
    bill_days: 365,
    battery_interest: "compare",
    battery_usable_kwh: 10,
  }, solarPeaksInOneMonth, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.battery.status, "indicative_energy_comparison");
  assert.equal(result.battery.annual_charge_energy_range_kwh[1], 0);
  assert.equal(result.battery.annual_delivered_energy_range_kwh[1], 0);
  assert.equal(result.battery.incremental_annual_savings_range_aud[1], 0);
  assert.equal(result.battery.monthly_energy_match_assumption, "customer_entered_monthly_grid_import_profile");
  assert.match(result.battery.message, /matched only against that month’s residual grid imports/);
});

test("battery market reference is dated, capacity-matched, distinct from quotes, and never drives payback", () => {
  const result = buildDetailedComparison({ ...input, battery_interest: "compare", battery_usable_kwh: 10, battery_quote_aud: null }, resource, benchmark);
  const battery = result.battery;
  assert.equal(battery.market_price_reference.status, "indicative_published_market_average");
  assert.equal(battery.market_price_reference.battery_only_installed_average_aud, 7784);
  assert.equal(battery.market_price_reference.with_inverter_installed_average_aud, 8284);
  assert.equal(battery.market_price_reference.includes_gst, true);
  assert.equal(battery.market_price_reference.includes_federal_battery_rebate_as_reported_by_source, true);
  assert.equal(battery.market_price_reference.benchmark_is_quote, false);
  assert.equal(battery.market_price_reference.interpolation_used, false);
  const withInstallDate = buildDetailedComparison({ ...input, battery_interest: "compare", battery_usable_kwh: 10, battery_install_date: "2026-10-27" }, resource, benchmark).battery.potential_stcs;
  assert.equal(withInstallDate.estimated_stcs, 68);
  assert.equal(withInstallDate.clearing_house_reference_value_aud_ex_gst, 2720);
  assert.equal(withInstallDate.clearing_house_reference_price_aud_ex_gst, 40);
  assert.equal(withInstallDate.value_is_guaranteed, false);
  assert.match(withInstallDate.eligibility_note, /cannot verify those conditions/);
  assert.match(withInstallDate.eligibility_note, /5–100 kWh nominal capacity/);
  assert.match(withInstallDate.eligibility_note, /Only one battery system per NMI/);
  assert.match(withInstallDate.eligibility_note, /capped at its first 50 kWh/);
  assert.equal(withInstallDate.eligibility_source_url, "https://cer.gov.au/schemes/renewable-energy-target/small-scale-renewable-energy-scheme/small-scale-renewable-energy-systems/solar-batteries");

  assert.equal(battery.installed_cost_aud, null);
  assert.equal(battery.simple_incremental_payback_years, null);
  assert.equal(battery.incremental_cashflows_10_years, null);
  const interpolated = buildDetailedComparison({ ...input, battery_interest: "compare", battery_usable_kwh: 15, battery_quote_aud: null }, resource, benchmark).battery.market_price_reference;
  assert.equal(interpolated.interpolation_used, true);
  assert.equal(interpolated.battery_only_installed_average_aud, Math.round((7784 + 14972) / 2));
  const outsideIndex = buildDetailedComparison({ ...input, battery_interest: "compare", battery_usable_kwh: 7, battery_quote_aud: null }, resource, benchmark).battery.market_price_reference;
  assert.equal(outsideIndex, null);
});


test("battery cashflow adds the quoted battery to the same solar-only base and discloses excluded costs", () => {
  const result = buildDetailedComparison({ ...input, battery_interest: "compare", battery_usable_kwh: 10, battery_quote_aud: 5000 }, resource, benchmark);
  const battery = result.battery;
  assert.equal(battery.status, "indicative_energy_comparison");
  assert.equal(battery.installed_cost_aud, 5000);
  assert.equal(battery.incremental_cashflows_10_years.length, 11);
  assert.equal(battery.incremental_cashflows_10_years[0].capital_cost_aud, 5000);
  assert.equal(battery.incremental_cashflows_10_years[0].net_cashflow_aud, -5000);
  assert.equal(battery.annual_maintenance_rate_assumption, 0.005);
  assert.ok(battery.annual_charge_energy_range_kwh[0] <= battery.annual_charge_energy_range_kwh[1]);
  assert.ok(battery.annual_delivered_energy_range_kwh[0] <= battery.annual_delivered_energy_range_kwh[1]);
  assert.equal(battery.annual_maintenance_cost_assumption_aud, 25);
  assert.equal(battery.incremental_cashflows_10_years[1].maintenance_cost_aud, 25);
  assert.equal(battery.incremental_cashflows_10_years[1].net_cashflow_aud, battery.incremental_cashflows_10_years[1].bill_saving_aud - 25);
  assert.equal(battery.incremental_net_annual_savings_mid_aud, battery.incremental_annual_savings_mid_aud - 25);
  assert.deepEqual(battery.incremental_ten_year_sensitivity.map(row => row.annual_import_tariff_growth), [0, 0.02, 0.04]);
  assert.ok(battery.incremental_ten_year_sensitivity[0].year_10_incremental_outcome_aud
    <= battery.incremental_ten_year_sensitivity[1].year_10_incremental_outcome_aud);
  assert.deepEqual(battery.incremental_feed_in_sensitivity.map(row => row.annual_feed_in_tariff_change), [0, -0.02, -0.04]);
  assert.ok(battery.incremental_feed_in_sensitivity[0].year_10_incremental_outcome_aud
    <= battery.incremental_feed_in_sensitivity[1].year_10_incremental_outcome_aud);
  assert.ok(battery.incremental_feed_in_sensitivity[1].year_10_incremental_outcome_aud
    <= battery.incremental_feed_in_sensitivity[2].year_10_incremental_outcome_aud);
  assert.ok(battery.message.includes("battery replacement"));
});

test("entered replacement costs are shown separately and deducted in their specified year", () => {
  const base = buildDetailedComparison(input, resource, benchmark);
  const withReplacement = buildDetailedComparison({ ...input, solar_replacement_cost_aud: 2400, solar_replacement_year: 5 }, resource, benchmark);
  assert.equal(withReplacement.status, "estimate");
  const baseFlow = base.scenarios[1].cashflows_10_years[5];
  const replacementFlow = withReplacement.scenarios[1].cashflows_10_years[5];
  assert.equal(baseFlow.replacement_cost, 0);
  assert.equal(replacementFlow.replacement_cost, 2400);
  assert.equal(baseFlow.net_cashflow - replacementFlow.net_cashflow, 2400);
  assert.equal(baseFlow.cumulative - replacementFlow.cumulative, 2400);
  assert.match(withReplacement.assumptions.replacements_within_ten_years, /entered costs and years included/i);
  assert.equal(buildDetailedComparison({ ...input, solar_replacement_cost_aud: 2400 }, resource, benchmark).status, "limited");
  assert.equal(buildDetailedComparison({ ...input, solar_replacement_cost_aud: 2400, solar_replacement_year: 11 }, resource, benchmark).status, "limited");
});

test("battery replacement assumption reduces only the battery incremental cashflow in its selected year", () => {
  const common = { ...input, battery_interest: "compare", battery_usable_kwh: 10, battery_quote_aud: 5000 };
  const base = buildDetailedComparison(common, resource, benchmark).battery;
  const withReplacement = buildDetailedComparison({ ...common, battery_replacement_cost_aud: 3000, battery_replacement_year: 7 }, resource, benchmark).battery;
  assert.equal(withReplacement.incremental_cashflows_10_years[7].replacement_cost_aud, 3000);
  assert.equal(base.incremental_cashflows_10_years[7].replacement_cost_aud, 0);
  assert.equal(base.incremental_cashflows_10_years[7].cumulative_aud - withReplacement.incremental_cashflows_10_years[7].cumulative_aud, 3000);
  assert.equal(buildDetailedComparison({ ...common, battery_replacement_year: 7 }, resource, benchmark).status, "limited");
});

test("battery payback stays unavailable when savings are zero or exceed the 100-year model limit", () => {
  const result = buildDetailedComparison({ ...input, fit_rate: 10, battery_interest: "compare", battery_usable_kwh: 10, battery_quote_aud: 5000 }, resource, benchmark);
  assert.equal(result.battery.status, "indicative_energy_comparison");
  assert.deepEqual(result.battery.simple_incremental_payback_years, [null, null]);
});

test("existing PV battery comparison requires confirmed absence of a battery and reports a quote-based increment", () => {
  const common = {
    ...input, existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 4200, existing_pv_export_kwh: 2500,
    battery_interest: "compare", battery_usable_kwh: 10, battery_quote_aud: 11000,
  };
  const eligible = buildDetailedComparison({ ...common, battery_status: "no" }, resource, benchmark).battery;
  assert.equal(eligible.status, "indicative_energy_comparison");
  assert.deepEqual(eligible.chargeable_existing_exports_fraction_range, [0.25, 0.65]);
  assert.equal(eligible.round_trip_efficiency_assumption, 0.9);
  assert.equal(eligible.annual_full_equivalent_cycles_cap, 250);
  assert.equal(eligible.incremental_cashflows_10_years.length, 11);
  assert.equal(eligible.annual_maintenance_rate_assumption, 0.005);
  assert.equal(eligible.annual_maintenance_cost_assumption_aud, 55);
  assert.equal(eligible.incremental_cashflows_10_years[1].maintenance_cost_aud, 55);
  assert.equal(eligible.incremental_cashflows_10_years[1].net_cashflow_aud, eligible.incremental_cashflows_10_years[1].bill_saving_aud - 55);
  assert.ok(eligible.simple_incremental_payback_years);

  const alreadyHasBattery = buildDetailedComparison({ ...common, battery_status: "yes" }, resource, benchmark).battery;
  assert.equal(alreadyHasBattery.status, "already_installed");
  assert.equal("incremental_annual_savings_range_aud" in alreadyHasBattery, false);

  const unknown = buildDetailedComparison({ ...common, battery_status: "unsure" }, resource, benchmark).battery;
  assert.equal(unknown.status, "more_information_needed");
  assert.equal("incremental_annual_savings_range_aud" in unknown, false);
});

test("existing PV produces an incremental comparison from current generation and export data", () => {
  const result = buildDetailedComparison({
    ...input, existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 4200, existing_pv_export_kwh: 2500,
    battery_status: "no", battery_interest: "compare", battery_usable_kwh: 10,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.model_version, "ewm-existing-pv-incremental-pvgis-2026-10-28-v10");
  assert.equal(result.assumptions.existing_pv_self_consumption_kwh, 1700);
  assert.deepEqual(result.modeled_bill_range_aud, [1868, 1868]);
  assert.equal(result.modeled_bill_from_usage_aud, 1868);
  assert.deepEqual(result.assumptions.existing_export_credit_range_aud, [125, 125]);
  assert.equal(result.assumptions.baseline_reconciliation_subtracts_existing_export_credit, true);
  assert.equal(result.battery.status, "indicative_energy_comparison");
  assert.equal(result.battery.reference_scenario_label, "your current solar system");
  assert.ok(result.battery.incremental_annual_savings_range_aud[1] > 0);
  assert.equal(result.battery.incremental_cashflows_10_years, null);
  assert.equal(result.battery.simple_incremental_payback_years, null);
  assert.equal(result.battery.market_price_reference.battery_only_installed_average_aud, 7784);

  const options = result.scenarios.filter((scenario) => scenario.status === "estimate");
  assert.equal(options.length, 2);
  for (const option of options) {
    assert.ok(option.size_kw >= 3);
    assert.ok(option.total_system_size_kw > 3);
    assert.ok(option.generation_range_kwh[0] > 0);
    assert.ok(option.annual_savings_range_aud[0] <= option.annual_savings_range_aud[1]);
    assert.ok(option.annual_savings_range_aud[1] <= result.annual_bill_aud);
    assert.ok(option.installed_cost_range_aud[0] <= option.installed_cost_range_aud[1]);
  }
});

test("existing-solar battery comparison uses continuous interval dispatch when a verified profile is supplied", () => {
  const start = Date.parse("2025-01-01T00:00:00Z");
  const rows = Array.from({ length: 14_400 }, (_, index) => {
    const slot = index % 48;
    return [start + index * 1_800_000, slot >= 24 && slot < 32 ? 0 : 0.2, slot >= 24 && slot < 32 ? 0.85 : 0];
  });
  const validated = validateIntervalProfile(rows);
  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  const result = buildDetailedComparison({
    ...input, existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 4200, existing_pv_export_kwh: 2500,
    battery_status: "no", battery_interest: "compare", battery_usable_kwh: 10,
    interval_profile: validated.profile,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.battery.status, "indicative_energy_comparison");
  assert.equal(result.battery.interval_data_used, true);
  assert.equal(result.battery.interval_data_minutes, 30);
  assert.ok(result.battery.interval_data_coverage_days >= 300);
  assert.ok(result.battery.incremental_annual_savings_range_aud[1] > 0);
  assert.match(result.battery.message, /supplied 30-minute import\/export intervals/);
  assert.match(result.battery.message, /blended import and feed-in rates; time-of-use windows/);
  assert.equal(result.assumptions.battery_interval_data_used, true);
  assert.ok(result.assumptions.battery_interval_data_coverage_days >= 300);
  assert.equal("interval_profile" in result, false);
});

test("existing-solar bill reconciliation never displays a negative current bill when export credits exceed modeled charges", () => {
  const result = buildDetailedComparison({
    ...input, bill_total: 150, bill_days: 91, kwh_period: 150, tariff_type: "flat",
    flat_rate: 0.25, daily_supply_charge: 1.2, fit_rate: 0.10,
    existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 7000, existing_pv_export_kwh: 6500,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.deepEqual(result.modeled_bill_range_aud, [0, 0]);
  assert.equal(result.baseline_export_credits_exceed_modeled_charges, true);
  assert.match(result.baseline_reconciliation, /floored at \$0/);
  assert.match(result.baseline_reconciliation, /carry-forward or payment rules are not modeled/);
});

test("existing-solar inferred use adds export credits back and subtracts bill demand charges", () => {
  const withFit = buildDetailedComparison({
    ...input, kwh_period: null, existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 4200, existing_pv_export_kwh: 2500, fit_rate: 0.10,
  }, resource, benchmark);
  const withoutFit = buildDetailedComparison({
    ...input, kwh_period: null, existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 4200, existing_pv_export_kwh: 2500, fit_rate: 0,
  }, resource, benchmark);
  assert.equal(withFit.status, "estimate");
  assert.equal(withoutFit.status, "estimate");
  assert.ok(withFit.annual_usage_range_kwh[0] > withoutFit.annual_usage_range_kwh[0]);
});

test("existing PV returns no upgrade numbers when current system readings are missing or inconsistent", () => {
  const missing = buildDetailedComparison({ ...input, existing_solar: "yes" }, resource, benchmark);
  assert.equal(missing.status, "limited");
  assert.match(missing.message, /annual generation.*annual solar exports/i);
  const inconsistent = buildDetailedComparison({
    ...input, existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 2000, existing_pv_export_kwh: 2100,
  }, resource, benchmark);
  assert.equal(inconsistent.status, "limited");
  assert.equal("scenarios" in inconsistent, false);
});




test("existing-PV bill reconciliation stays unavailable when billed import kWh are unknown", () => {
  const result = buildDetailedComparison({
    ...input, kwh_period: null, existing_solar: "yes", existing_pv_size_kw: 3,
    existing_pv_generation_kwh: 4200, existing_pv_export_kwh: 2500,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.modeled_bill_from_usage_aud, null);
  assert.equal(result.modeled_bill_range_aud, null);
  assert.equal(result.baseline_difference_range_aud, null);
  assert.match(result.baseline_reconciliation, /without billed grid-import kWh/i);
});

test("battery comparison with missing capacity requests information without inventing savings or payback", () => {
  const result = buildDetailedComparison({
    ...input, battery_interest: "compare", battery_usable_kwh: null, battery_quote_aud: null,
  }, resource, benchmark);
  const battery = result.battery;
  assert.equal(battery.status, "more_information_needed");
  assert.match(battery.message, /usable battery capacity/i);
  assert.equal("installed_cost_aud" in battery, false);
  assert.equal("incremental_cashflows_10_years" in battery, false);
  assert.equal("simple_incremental_payback_years" in battery, false);
});

test("time-of-use tariff uses the supplied peak-period usage share", () => {
  const result = buildDetailedComparison({ ...input, tariff_type: "tou", flat_rate: null, peak_rate: 0.4, offpeak_rate: 0.2, peak_usage_share: 0.25 }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.deepEqual(result.assumptions.input_tariff_range_aud_per_kwh, [0.25, 0.25]);
});

test("time-of-use tariff retains a broad range when interval share is unknown", () => {
  const result = buildDetailedComparison({ ...input, tariff_type: "tou", flat_rate: null, peak_rate: 0.4, offpeak_rate: 0.2 }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.deepEqual(result.assumptions.input_tariff_range_aud_per_kwh, [0.26, 0.34]);
});

test("TOU tariff does not discard unpriced controlled-load usage", () => {
  const missingRate = buildDetailedComparison({
    ...input, tariff_type: "tou", flat_rate: null, peak_rate: 0.4, offpeak_rate: 0.2,
    controlled_usage_share: 0.2, controlled_rate: null,
  }, resource, benchmark);
  assert.equal(missingRate.status, "limited");
  assert.match(missingRate.message, /both the controlled-load rate and its share/i);
  const missingShare = buildDetailedComparison({
    ...input, tariff_type: "tou", flat_rate: null, peak_rate: 0.4, offpeak_rate: 0.2,
    controlled_usage_share: null, controlled_rate: 0.12,
  }, resource, benchmark);
  assert.equal(missingShare.status, "limited");
});

test("controlled-load usage is blended with the standard rate only from a complete split", () => {
  const complete = buildDetailedComparison({ ...input, tariff_type: "controlled-load", flat_rate: 0.3, controlled_rate: 0.12, controlled_usage_share: 0.3 }, resource, benchmark);
  assert.equal(complete.status, "estimate");
  assert.deepEqual(complete.assumptions.input_tariff_range_aud_per_kwh, [0.246, 0.246]);
  const missing = buildDetailedComparison({ ...input, tariff_type: "controlled-load", flat_rate: 0.3, controlled_rate: 0.12 }, resource, benchmark);
  assert.equal(missing.status, "limited");
});

test("demand tariff includes the annualized charge in the bill baseline but claims no demand saving", () => {
  const result = buildDetailedComparison({
    ...input, tariff_type: "demand", kwh_period: 1200, flat_rate: 0.3,
    demand_charge_aud_per_kw: 4, demand_period: "month", peak_demand_kw: 4,
  }, resource, benchmark);
  assert.equal(result.status, "estimate");
  assert.equal(result.assumptions.demand_charge_annualized_aud, 192);
  assert.equal(result.assumptions.demand_charge_savings_modeled, false);
  assert.equal(result.assumptions.demand_charge_is_included_in_total_bill_baseline, true);
  const inferred = buildDetailedComparison({
    ...input, kwh_period: null, tariff_type: "flat", flat_rate: 0.3,
    demand_charge_aud_per_kw: 4, demand_period: "month", peak_demand_kw: 4,
  }, resource, benchmark);
  const bill = 500 * 365.25 / 91;
  const demandAdjustedUse = (bill - 1.5 * 365.25 - 192) / 0.3;
  assert.equal(inferred.status, "estimate");
  assert.equal(inferred.annual_usage_range_kwh[0], Math.floor(demandAdjustedUse));
  assert.equal(inferred.annual_usage_range_kwh[1], Math.ceil(demandAdjustedUse));
  assert.equal(result.modeled_bill_from_usage_aud, 2185);
  assert.match(result.baseline_reconciliation, /any entered demand charge/);
  assert.doesNotMatch(result.baseline_reconciliation, /flat-rate usage inputs/);
  const partialFlatDemand = buildDetailedComparison({ ...input, tariff_type: "flat", demand_charge_aud_per_kw: 4 }, resource, benchmark);
  assert.equal(partialFlatDemand.status, "limited");
  const completeFlatDemand = buildDetailedComparison({ ...input, tariff_type: "flat", demand_charge_aud_per_kw: 4, demand_period: "month", peak_demand_kw: 4 }, resource, benchmark);
  assert.equal(completeFlatDemand.modeled_bill_from_usage_aud, 2185);
  assert.match(completeFlatDemand.baseline_reconciliation, /any entered demand charge/);
  const missing = buildDetailedComparison({ ...input, tariff_type: "demand", kwh_period: 1200, flat_rate: 0.3 }, resource, benchmark);
  assert.equal(missing.status, "limited");
});

test("commercial site receives a bill-only baseline without residential solar prices or savings", () => {
  const result = buildDetailedComparison({ ...input, property_type: "business", tariff_type: "demand", demand_charge_aud_per_kw: 4, demand_period: "month", peak_demand_kw: 4 }, resource, benchmark);
  assert.equal(result.status, "limited");
  assert.equal(result.baseline_only, true);
  assert.equal(result.annual_usage_range_kwh[0], Math.floor(1200 * 365.25 / 91));
  assert.equal(result.assumptions.demand_charge_annualized_aud, 192);
  assert.equal("scenarios" in result, false);
  const missingUsage = buildDetailedComparison({ ...input, property_type: "farm", tariff_type: "business-mixed", flat_rate: 0.3, kwh_period: null }, resource, benchmark);
  assert.equal(missingUsage.baseline_only, undefined);
  assert.equal("scenarios" in missingUsage, false);
});

test("business mixed tariff uses entered time-of-use rates alongside controlled load even if a flat rate is also present", () => {
  const result = buildDetailedComparison({
    ...input,
    property_type: "business",
    tariff_type: "business-mixed",
    bill_total: 1000,
    bill_days: 91,
    kwh_period: 1200,
    daily_supply_charge: 1.5,
    flat_rate: 0.3,
    peak_rate: 0.5,
    offpeak_rate: 0.2,
    peak_usage_share: 0.3,
    controlled_rate: 0.1,
    controlled_usage_share: 0.2,
  }, resource, benchmark);
  assert.equal(result.status, "limited");
  assert.equal(result.baseline_only, true);
  assert.deepEqual(result.assumptions.input_tariff_range_aud_per_kwh, [0.27, 0.27]);
  assert.equal(result.modeled_bill_from_usage_aud, 1848);
  assert.equal(result.assumptions.demand_charge_savings_modeled, false);
  assert.equal("scenarios" in result, false);
});

const calculatorSource = await readFile(new URL("../../calculator.js", import.meta.url), "utf8");

test("interactive result and PDF identify battery market reference separately from quote and payback", () => {
  assert.match(calculatorSource, /published national installed averages/);
  assert.match(calculatorSource, /market_price_reference/);
  assert.match(calculatorSource, /not a quote or a price range/);
  assert.match(calculatorSource, /Published national installed average/);
  assert.match(calculatorSource, /do not deduct the rebate again/);
  assert.match(calculatorSource, /indicative ceiling reference/);
  assert.match(calculatorSource, /battery\.reference_scenario_label \|\| "solar option A"/);
  assert.match(calculatorSource, /not a guaranteed customer discount/);
  assert.match(calculatorSource, /excluding GST/);

});


test("interactive results and PDF show PVGIS seasonal generation without implying monthly bill prediction", () => {
  assert.match(calculatorSource, /PVGIS monthly solar-resource variation is included/);
  assert.match(calculatorSource, /Seasonal generation by month/);
  assert.match(calculatorSource, /assumes an even monthly split/i);
});

test("interactive results and PDF label the existing-solar export-credit reconciliation range", () => {
  assert.match(calculatorSource, /Existing-solar bill reconciliation: reconstructed current annual bill/);
  assert.match(calculatorSource, /Existing-solar current-bill reconstruction:/);
  assert.match(calculatorSource, /existing export credits deducted/);
});

test("interactive results and PDF show independent feed-in tariff sensitivity", () => {
  assert.match(calculatorSource, /Annual feed-in change 0% \/ −2% \/ −4%/);
  assert.match(calculatorSource, /annual_feed_in_tariff_change/);
  assert.match(calculatorSource, /Outcome under annual feed-in change/);
  assert.doesNotMatch(calculatorSource, /Feed-in value is flat|Feed-in opportunity cost is held flat/);
});

test("interactive results and PDF disclose replacement inputs and show replacement cashflow separately", () => {
  assert.match(calculatorSource, /solar_replacement_cost_aud/);
  assert.match(calculatorSource, /battery_replacement_cost_aud/);
  assert.match(calculatorSource, /row\.replacement_cost/);
  assert.match(calculatorSource, /row\.replacement_cost_aud/);
  assert.match(calculatorSource, /unentered replacements, finance, tax and actual capacity fade are not modelled/i);
  assert.match(calculatorSource, /Simple payback is installed price divided by first-year savings and does not include later maintenance or replacement/i);
});

test("partial-year bills retain low baseline confidence while full-year flat-rate inputs may be medium", () => {
  const partialYear = buildDetailedComparison(input, resource, benchmark);
  assert.equal(partialYear.baseline_confidence, "low");
  const fullYear = buildDetailedComparison({
    ...input,
    bill_total: Math.round(input.bill_total * 365 / input.bill_days),
    bill_days: 365,
    kwh_period: Math.round(input.kwh_period * 365 / input.bill_days),
  }, resource, benchmark);
  assert.equal(fullYear.baseline_confidence, "medium");
});



test("seasonal effective import rates weight monthly solar savings and reconciliation", () => {
  const monthlyUsageKwh = [180, 160, 150, 120, 100, 90, 95, 105, 120, 145, 165, 170];
  const monthlyRates = [0.12, 0.13, 0.14, 0.15, 0.18, 0.22, 0.25, 0.24, 0.20, 0.17, 0.14, 0.13];
  const seasonal = buildDetailedComparison({ ...input, monthly_usage_kwh: monthlyUsageKwh, monthly_import_rate_aud_per_kwh: monthlyRates }, resource, benchmark);
  assert.equal(seasonal.status, "estimate");
  assert.equal(seasonal.model_version, "ewm-detailed-pvgis-monthly-seasonal-tariff-2026-10-28-v10");
  assert.equal(seasonal.assumptions.monthly_import_tariff_profile_used, true);
  const expectedRate = monthlyUsageKwh.reduce((sum, kwh, index) => sum + kwh * monthlyRates[index], 0) / monthlyUsageKwh.reduce((sum, kwh) => sum + kwh, 0);
  assert.ok(Math.abs(seasonal.assumptions.energy_weighted_monthly_import_rate_aud_per_kwh - expectedRate) < 1e-12);
  assert.equal(seasonal.baseline_difference_aud, null);
  assert.match(seasonal.baseline_reconciliation, /weights 12 customer-entered monthly effective import rates/i);
  assert.match(calculatorSource, /Seasonal tariff basis/);
  assert.match(calculatorSource, /The displayed annual bill is annualized from the selected bill period separately/);
  assert.match(calculatorSource, /lastReportInput = \{/);
  assert.match(calculatorSource, /monthly_usage_kwh: \[\.\.\.monthlyUsageProfile\]/);
  assert.match(calculatorSource, /monthly_import_rate_aud_per_kwh: \[\.\.\.monthlyImportRateProfile\]/);
  assert.match(calculatorSource, /pair\("Monthly grid imports"/);
  assert.match(calculatorSource, /pair\("Monthly effective rates"/);
  assert.match(calculatorSource, /sessionStorage\.setItem\(summaryKey, JSON\.stringify\(\{ input: data, estimate: body \}\)\)/);
  const flow = seasonal.scenarios[1].monthly_energy_flow_midpoint;
  const monthlyValue = flow.reduce((sum, month, index) => sum + month.direct_use_kwh * monthlyRates[index], 0);
  const exportValue = flow.reduce((sum, month) => sum + month.export_kwh, 0) * input.fit_rate;
  const expectedSaving = Math.min(Math.max(0, seasonal.annual_bill_aud - 1.5 * 365.25), monthlyValue + exportValue);
  assert.equal(seasonal.scenarios[1].mid_annual_saving_aud, Math.round(expectedSaving));
  const unsupported = buildDetailedComparison({ ...input, monthly_import_rate_aud_per_kwh: monthlyRates }, resource, benchmark);
  assert.equal(unsupported.status, "limited");
  assert.match(unsupported.message, /matching 12-month grid-import profile/i);
  const incomplete = buildDetailedComparison({ ...input, monthly_usage_kwh: monthlyUsageKwh, monthly_import_rate_aud_per_kwh: monthlyRates.slice(1) }, resource, benchmark);
  assert.equal(incomplete.status, "limited");
  assert.match(incomplete.message, /all 12 effective monthly import rates/i);
});
