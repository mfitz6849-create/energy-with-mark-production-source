const object = value =>
  value && typeof value === "object" && !Array.isArray(value) ? value : null;
const boundedText = (value, max) =>
  typeof value === "string" && value.length <= max ? value : null;
const finite = (value, min, max) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
const bool = value => typeof value === "boolean" ? value : null;

function numberPair(value, min, max, nullable = false) {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const pair = value.map(item => nullable && item === null ? null : finite(item, min, max));
  return pair.some((item, index) => item === null && !(nullable && value[index] === null)) ? null : pair;
}

function readInputs(value) {
  const raw = object(value);
  if (!raw) return null;
  const inputs = {};
  const enums = {
    property_type: ["home", "apartment", "business", "farm", "community"],
    tariff_type: ["", "flat", "tou", "controlled-load", "demand", "business-mixed"],
    usage_timing: ["daytime", "mixed", "evening", "seasonal", "unsure"],
    existing_solar: ["yes", "no", "unsure"],
    battery_status: ["", "yes", "no", "unsure"],
    battery_interest: ["yes", "no", "compare", "unsure"],
  };
  for (const [key, choices] of Object.entries(enums)) {
    if (key === "battery_status" && (raw[key] === undefined || raw[key] === "")) { inputs[key] = null; continue; }
    if (typeof raw[key] !== "string" || !choices.includes(raw[key])) return null;
    inputs[key] = raw[key];
  }
  if (typeof raw.postcode !== "string" || !/^\d{4}$/.test(raw.postcode)) return null;
  inputs.postcode = raw.postcode;
  const ranges = {
    bill_total: [1, 20000], bill_days: [1, 366], kwh_period: [0, 1000000],
    daily_supply_charge: [0, 100], flat_rate: [0, 10], peak_rate: [0, 10], offpeak_rate: [0, 10],
    controlled_rate: [0, 10], fit_rate: [0, 10], battery_usable_kwh: [5, 50], battery_quote_aud: [1, 100000],
  };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const item = raw[key];
    if (item === undefined || item === null || item === "") { inputs[key] = null; continue; }
    const number = typeof item === "number" ? item : typeof item === "string" && item.trim() ? Number(item) : NaN;
    if (!Number.isFinite(number) || number < min || number > max || key === "bill_days" && !Number.isInteger(number)) return null;
    inputs[key] = number;
  }
  const existingPvRanges = {
    existing_pv_size_kw: [0.1, 100],
    existing_pv_generation_kwh: [0, 200000],
    existing_pv_export_kwh: [0, 200000],
  };
  for (const [key, [min, max]] of Object.entries(existingPvRanges)) {
    const item = raw[key];
    if (inputs.existing_solar !== "yes" || item === undefined || item === null || item === "") {
      inputs[key] = null;
      continue;
    }
    const number = typeof item === "number" ? item : typeof item === "string" && item.trim() ? Number(item) : NaN;
    if (!Number.isFinite(number) || number < min || number > max) return null;
    inputs[key] = number;
  }
  if (inputs.existing_pv_generation_kwh !== null && inputs.existing_pv_export_kwh !== null
    && inputs.existing_pv_export_kwh > inputs.existing_pv_generation_kwh) return null;
  if (raw.battery_install_date !== undefined && raw.battery_install_date !== null && raw.battery_install_date !== "") {
    if (typeof raw.battery_install_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.battery_install_date)) return null;
    const date = new Date(raw.battery_install_date + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw.battery_install_date) return null;
    inputs.battery_install_date = raw.battery_install_date;
  } else inputs.battery_install_date = null;
  // Privacy boundary: detailed monthly grid-import and monthly tariff profiles
  // are for the customer's in-browser estimate/PDF, not their named CRM enquiry.
  // Even a crafted direct POST must not persist those 12-month readings.
  inputs.monthly_usage_kwh = null;
  inputs.monthly_import_rate_aud_per_kwh = null;
  if (raw.future_loads !== undefined && raw.future_loads !== null && raw.future_loads !== "") {
    if (typeof raw.future_loads !== "string" || raw.future_loads.length > 600) return null;
    inputs.future_loads = raw.future_loads.trim();
  } else inputs.future_loads = null;
  return inputs;
}

function readCashflows(value) {
  if (!Array.isArray(value) || value.length !== 11) return null;
  const rows = value.map((entry, index) => {
    const row = object(entry);
    if (!row || row.year !== index) return null;
    const bill_saving = finite(row.bill_saving, 0, 1000000);
    const maintenance = finite(row.maintenance, 0, 1000000);
    const net_cashflow = finite(row.net_cashflow, -2000000, 2000000);
    const cumulative = finite(row.cumulative, -2000000, 2000000);
    const annual_bill_aud = row.annual_bill_aud === undefined || row.annual_bill_aud === null ? null : finite(row.annual_bill_aud, 0, 1000000);
    const bill_after_solar_aud = row.bill_after_solar_aud === undefined || row.bill_after_solar_aud === null ? null : finite(row.bill_after_solar_aud, 0, 1000000);
    const badAnnualBill = row.annual_bill_aud !== undefined && row.annual_bill_aud !== null && annual_bill_aud === null;
    const badRemainingBill = row.bill_after_solar_aud !== undefined && row.bill_after_solar_aud !== null && bill_after_solar_aud === null;
    if ([bill_saving, maintenance, net_cashflow, cumulative].some(item => item === null) || badAnnualBill || badRemainingBill) return null;
    return { year: index, annual_bill_aud, bill_after_solar_aud, bill_saving, maintenance, net_cashflow, cumulative };
  });
  return rows.some(row => row === null) ? null : rows;
}

function readTenYearSensitivity(value) {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const expectedGrowth = [0, 0.02, 0.04];
  const rows = value.map((entry, index) => {
    const row = object(entry);
    if (!row || row.annual_import_tariff_growth !== expectedGrowth[index]) return null;
    const outcome = finite(row.year_10_net_outcome_aud, -2000000, 2000000);
    return outcome === null ? null : { annual_import_tariff_growth: expectedGrowth[index], year_10_net_outcome_aud: outcome };
  });
  return rows.some(row => row === null) ? null : rows;
}

function readScenarios(value) {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const names = ["No change", "Solar option A", "Solar option B"];
  const scenarios = value.map((entry, index) => {
    const row = object(entry);
    if (!row || row.name !== names[index] || !["baseline", "estimate"].includes(String(row.status))) return null;
    const result = { name: names[index], status: row.status };
    if (index === 0) {
      const annual = finite(row.annual_bill_aud, 0, 1000000);
      const cost = finite(row.installed_cost_aud, 0, 0);
      const cashflows = readCashflows(row.cashflows_10_years);
      if (annual === null || cost === null || !cashflows) return null;
      result.annual_bill_aud = annual;
      result.installed_cost_aud = cost;
      result.cashflows_10_years = cashflows;
    } else {
      const size = finite(row.size_kw, 3, 10);
      const generation = numberPair(row.generation_range_kwh, 0, 100000);
      const savings = numberPair(row.annual_savings_range_aud, 0, 1000000);
      const remaining = numberPair(row.remaining_bill_range_aud, 0, 1000000);
      const cost = numberPair(row.installed_cost_range_aud, 0, 1000000);
      const payback = numberPair(row.simple_payback_range_years, 0, 100, true);
      const midSaving = finite(row.mid_annual_saving_aud, 0, 1000000);
      const midGeneration = finite(row.mid_generation_kwh, 0, 100000);
      const midDirect = finite(row.mid_direct_use_kwh, 0, 100000);
      const midExport = finite(row.mid_export_kwh, 0, 100000);
      const midCapex = finite(row.mid_capex_aud, 0, 1000000);
      const cashflows = readCashflows(row.cashflows_10_years);
      const sensitivity = row.ten_year_sensitivity === undefined || row.ten_year_sensitivity === null ? null : readTenYearSensitivity(row.ten_year_sensitivity);
      if ([size, midSaving, midGeneration, midDirect, midExport, midCapex].some(item => item === null)
        || !generation || !savings || !remaining || !cost || !payback || !cashflows
        || row.ten_year_sensitivity !== undefined && row.ten_year_sensitivity !== null && !sensitivity) return null;
      Object.assign(result, { size_kw: size, generation_range_kwh: generation, annual_savings_range_aud: savings,
        remaining_bill_range_aud: remaining, installed_cost_range_aud: cost, simple_payback_range_years: payback,
        mid_annual_saving_aud: midSaving, mid_generation_kwh: midGeneration, mid_direct_use_kwh: midDirect,
        mid_export_kwh: midExport, mid_capex_aud: midCapex, cashflows_10_years: cashflows, ten_year_sensitivity: sensitivity });
    }
    return result;
  });
  return scenarios.some(item => item === null) ? null : scenarios;
}

function readBattery(value) {
  const raw = object(value);
  if (!raw) return null;
  const status = boundedText(raw.status, 48);
  const message = boundedText(raw.message, 1200);
  if (!status || !message) return null;
  const result = { status, message };
  for (const key of ["usable_capacity_kwh", "reference_solar_size_kw", "installed_cost_aud", "round_trip_efficiency_assumption", "maximum_equivalent_full_cycles_per_year_assumption"]) {
    if (raw[key] === undefined || raw[key] === null) { result[key] = null; continue; }
    const n = finite(raw[key], 0, key.includes("capacity") ? 50 : key.includes("cycles") ? 1000 : 100000);
    if (n === null) return null;
    result[key] = n;
  }
  if (raw.incremental_annual_savings_range_aud !== undefined) {
    const pair = numberPair(raw.incremental_annual_savings_range_aud, 0, 1000000);
    if (!pair) return null;
    result.incremental_annual_savings_range_aud = pair;
  } else result.incremental_annual_savings_range_aud = null;
  if (raw.incremental_annual_savings_mid_aud === undefined || raw.incremental_annual_savings_mid_aud === null) result.incremental_annual_savings_mid_aud = null;
  else {
    const midSaving = finite(raw.incremental_annual_savings_mid_aud, 0, 1000000);
    if (midSaving === null) return null;
    result.incremental_annual_savings_mid_aud = midSaving;
  }
  if (raw.simple_incremental_payback_years === null || raw.simple_incremental_payback_years === undefined) result.simple_incremental_payback_years = null;
  else {
    const pair = numberPair(raw.simple_incremental_payback_years, 0, 100, true);
    if (!pair) return null;
    result.simple_incremental_payback_years = pair;
  }
  if (raw.incremental_cashflows_10_years === undefined || raw.incremental_cashflows_10_years === null) result.incremental_cashflows_10_years = null;
  else {
    if (!Array.isArray(raw.incremental_cashflows_10_years) || raw.incremental_cashflows_10_years.length !== 11) return null;
    const rows = raw.incremental_cashflows_10_years.map((entry, index) => {
      const row = object(entry);
      if (!row || row.year !== index) return null;
      const capital = finite(row.capital_cost_aud, 0, 100000);
      const saving = finite(row.bill_saving_aud, 0, 1000000);
      const net = finite(row.net_cashflow_aud, -100000, 1000000);
      const cumulative = finite(row.cumulative_aud, -100000, 5000000);
      if ([capital, saving, net, cumulative].some(item => item === null)) return null;
      return { year: index, capital_cost_aud: capital, bill_saving_aud: saving, net_cashflow_aud: net, cumulative_aud: cumulative };
    });
    if (rows.some(row => row === null)) return null;
    result.incremental_cashflows_10_years = rows;
  }
  if (raw.incremental_ten_year_sensitivity === undefined || raw.incremental_ten_year_sensitivity === null) result.incremental_ten_year_sensitivity = null;
  else {
    if (!Array.isArray(raw.incremental_ten_year_sensitivity) || raw.incremental_ten_year_sensitivity.length !== 3) return null;
    const expectedGrowth = [0, 0.02, 0.04];
    const rows = raw.incremental_ten_year_sensitivity.map((entry, index) => {
      const row = object(entry);
      if (!row || row.annual_import_tariff_growth !== expectedGrowth[index]) return null;
      const outcome = finite(row.year_10_incremental_outcome_before_unmodelled_battery_costs_aud, -100000, 5000000);
      return outcome === null ? null : { annual_import_tariff_growth: expectedGrowth[index], year_10_incremental_outcome_before_unmodelled_battery_costs_aud: outcome };
    });
    if (rows.some(row => row === null)) return null;
    result.incremental_ten_year_sensitivity = rows;
  }
  if (raw.potential_stcs === null || raw.potential_stcs === undefined) result.potential_stcs = null;
  else {
    const cert = object(raw.potential_stcs);
    if (!cert || typeof cert.status !== "string" || cert.status.length > 48) return null;
    const date = boundedText(cert.date, 10);
    const date_basis = boundedText(cert.date_basis, 48);
    const factor = cert.factor === null ? null : finite(cert.factor, 0, 20);
    const estimated = cert.estimated_stcs === null ? null : finite(cert.estimated_stcs, 0, 1000);
    if (!date || !date_basis || factor === undefined || estimated === undefined) return null;
    result.potential_stcs = { date, date_basis, factor, estimated_stcs: estimated, status: cert.status };
  }
  return result;
}

function readResource(value) {
  const raw = object(value);
  if (!raw) return null;
  const annual = finite(raw.annual_kwh_per_kw, 300, 2500);
  const variability = finite(raw.year_to_year_sd_kwh_per_kw, 0, 1000);
  const tilt = finite(raw.tilt_degrees, 0, 90);
  const source = boundedText(raw.source, 300);
  if (annual === null || variability === null || tilt === null || !source
    || !Array.isArray(raw.monthly_kwh_per_kw) || raw.monthly_kwh_per_kw.length !== 12) return null;
  const monthly = raw.monthly_kwh_per_kw.map(v => finite(v, 0, 500));
  if (monthly.some(v => v === null)) return null;
  return { annual_kwh_per_kw: annual, year_to_year_sd_kwh_per_kw: variability, monthly_kwh_per_kw: monthly, tilt_degrees: tilt, source };
}

function readAssumptions(value) {
  const raw = object(value);
  if (!raw) return null;
  const result = {};
  for (const key of ["input_tariff_range_aud_per_kwh", "supply_charge_range_aud_per_day", "feed_in_range_aud_per_kwh", "self_consumption_fraction_range", "installed_price_adjustment"]) {
    const pair = numberPair(raw[key], 0, key === "installed_price_adjustment" ? 2 : 100);
    if (!pair) return null;
    result[key] = pair;
  }
  const priceDate = boundedText(raw.installed_price_reference_date, 10);
  const degradation = finite(raw.annual_generation_degradation, 0, 1);
  const tariffGrowth = finite(raw.annual_import_tariff_increase, 0, 1);
  const maintenance = finite(raw.annual_maintenance_allowance_fraction_of_midpoint_capex, 0, 1);
  const replacements = boundedText(raw.replacements_within_ten_years, 180);
  const certificate = boundedText(raw.federal_solar_stc_treatment, 180);
  if (!priceDate || degradation === null || tariffGrowth === null || maintenance === null || !replacements || !certificate) return null;
  result.installed_price_reference_date = priceDate;
  result.installed_price_includes_gst = bool(raw.installed_price_includes_gst);
  result.federal_solar_stc_treatment = certificate;
  result.state_or_local_incentives_included = bool(raw.state_or_local_incentives_included);
  result.annual_generation_degradation = degradation;
  result.annual_import_tariff_increase = tariffGrowth;
  result.annual_maintenance_allowance_fraction_of_midpoint_capex = maintenance;
  result.replacements_within_ten_years = replacements;
  result.roof_orientation_shade_inverter_export_and_interval_load_verified = bool(raw.roof_orientation_shade_inverter_export_and_interval_load_verified);
  if (Object.values(result).some(item => item === null)) return null;
  return result;
}

function readEstimate(value) {
  const raw = object(value);
  if (!raw || raw.status !== "estimate" || typeof raw.model_version !== "string" || raw.model_version.length > 100
    || !["bill_reconciled_estimate", "billed_usage"].includes(String(raw.baseline_mode))
    || !["low", "medium"].includes(String(raw.baseline_confidence))) return null;
  const annual = finite(raw.annual_bill_aud, 0, 200000);
  const modeled = raw.modeled_bill_from_usage_aud === null ? null : finite(raw.modeled_bill_from_usage_aud, 0, 1000000);
  const difference = raw.baseline_difference_aud === null ? null : finite(raw.baseline_difference_aud, -1000000, 1000000);
  const reconciliation = boundedText(raw.baseline_reconciliation, 500);
  const scenarios = readScenarios(raw.scenarios);
  const battery = readBattery(raw.battery);
  const resource = readResource(raw.resource);
  const assumptions = readAssumptions(raw.assumptions);
  const uncertainty = numberPair(raw.annual_usage_range_kwh, 0, 10000000);
  if (annual === null || modeled === undefined || difference === undefined || !reconciliation || !scenarios || !battery || !resource || !assumptions || !uncertainty) return null;
  return {
    status: "estimate", model_version: raw.model_version, annual_bill_aud: annual,
    baseline_mode: raw.baseline_mode, baseline_confidence: raw.baseline_confidence,
    modeled_bill_from_usage_aud: modeled, baseline_difference_aud: difference,
    baseline_reconciliation: reconciliation, annual_usage_range_kwh: uncertainty,
    scenarios, battery, resource, assumptions,
  };
}

function readIncentives(value) {
  const raw = object(value);
  if (!raw || raw.status !== "official_eligibility_check_required") return null;
  const reviewed = boundedText(raw.reviewed_on, 10);
  const headline = boundedText(raw.headline, 120);
  const postcode = raw.postcode === null ? null : boundedText(raw.postcode, 4);
  const propertyType = boundedText(raw.property_type, 24);
  if (!reviewed || !headline || postcode === undefined || !propertyType) return null;
  const program = item => {
    if (item === null) return null;
    const row = object(item);
    if (!row || typeof row.status !== "string" || row.status.length > 48) return null;
    const title = boundedText(row.title, 120);
    const status = boundedText(row.status, 48);
    const message = boundedText(row.message, 800);
    const source = boundedText(row.source_url, 300);
    if (!title || !status || !message || !source || !source.startsWith("https://")) return null;
    const estimate = row.estimate === null ? null : boundedText(row.estimate, 120);
    if (estimate === undefined) return null;
    return { title, status, message, source_url: source, estimate };
  };
  const solar = program(raw.solar_stcs, "may_apply");
  const midScale = raw.mid_scale_solar === undefined || raw.mid_scale_solar === null ? null : program(raw.mid_scale_solar);
  const battery = raw.battery_program === null ? null : program(raw.battery_program, "check_if_battery_is_relevant");
  const state = program(raw.state_and_local, "postcode_search_required");
  const pricing = object(raw.pricing);
  if (!solar || raw.mid_scale_solar !== undefined && raw.mid_scale_solar !== null && !midScale || !state || !pricing) return null;
  const deducted = pricing.incentive_value_deducted_aud === null ? null : finite(pricing.incentive_value_deducted_aud, 0, 100000);
  const solarDiscount = bool(pricing.solar_certificate_discount_applied);
  const batteryDiscount = bool(pricing.battery_program_discount_applied);
  const stateDiscount = bool(pricing.state_or_local_incentive_applied);
  if (deducted === undefined || solarDiscount === null || batteryDiscount === null || stateDiscount === null) return null;
  return {
    reviewed_on: reviewed, postcode, property_type: propertyType, headline,
    installation_date_for_battery_check: boundedText(raw.installation_date_for_battery_check, 10),
    status: raw.status, solar_stcs: solar, mid_scale_solar: midScale, battery_program: battery, state_and_local: state,
    pricing: { incentive_value_deducted_aud: deducted, solar_certificate_discount_applied: solarDiscount, battery_program_discount_applied: batteryDiscount, state_or_local_incentive_applied: stateDiscount },
  };
}

export function sanitizeCalculatorSnapshot(value, recordedAt) {
  const source = object(value);
  if (!source || source.schema !== "ewm-detailed-calculator-input/v1") return null;
  const inputs = readInputs(source.inputs);
  const estimateRaw = object(source.estimate);
  const estimate = source.estimate === null ? null : readEstimate(source.estimate);
  const incentives = readIncentives(source.incentives ?? estimateRaw?.incentives);
  if (!inputs || source.estimate !== null && !estimate || !incentives) return null;
  const result = { schema: "ewm-calculator-snapshot/v2", source: "browser_submitted_calculator_answers", recorded_at: recordedAt, inputs, estimate, incentives };
  return new TextEncoder().encode(JSON.stringify(result)).byteLength <= 16000 ? result : null;
}


