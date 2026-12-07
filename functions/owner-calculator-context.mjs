const INPUT_FIELDS = {
  property_type: ["text", 24],
  postcode: ["text", 4],
  bill_total: ["number", 20000],
  bill_days: ["number", 366],
  kwh_period: ["number", 1000000],
  tariff_type: ["text", 24],
  daily_supply_charge: ["number", 100],
  flat_rate: ["number", 10],
  peak_rate: ["number", 10],
  offpeak_rate: ["number", 10],
  controlled_rate: ["number", 10],
  peak_usage_share_percent: ["number", 100],
  controlled_usage_share_percent: ["number", 100],
  demand_charge_aud_per_kw: ["number", 1000],
  demand_period: ["text", 12],
  peak_demand_kw: ["number", 5000],
  fit_rate: ["number", 10],
  usage_timing: ["text", 16],
  existing_solar: ["text", 8],
  existing_pv_size_kw: ["number", 100],
  existing_pv_generation_kwh: ["number", 200000],
  existing_pv_export_kwh: ["number", 200000],
  battery_status: ["text", 8],
  battery_interest: ["text", 8],
  battery_usable_kwh: ["number", 50],
  battery_quote_aud: ["number", 100000],
  future_loads: ["text", 600],
};

function safePair(value, maximum) {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const pair = value.map(item => item === null ? null : typeof item === "number" && Number.isFinite(item) && item >= 0 && item <= maximum ? item : undefined);
  return pair.some(item => item === undefined) ? null : pair;
}

function safeScenario(row) {
  if (!row || typeof row !== "object" || !["No change", "Solar option A", "Solar option B"].includes(row.name)) return null;
  const result = { name: row.name };
  for (const [key, max] of [["size_kw", 100], ["annual_bill_aud", 1000000]]) {
    if (typeof row[key] === "number" && Number.isFinite(row[key]) && row[key] >= 0 && row[key] <= max) result[key] = row[key];
  }
  for (const [key, max] of [["annual_savings_range_aud", 1000000], ["installed_cost_range_aud", 1000000], ["remaining_bill_range_aud", 1000000]]) {
    const pair = safePair(row[key], max);
    if (pair) result[key] = pair;
  }
  return result;
}

/** Return only a bounded, owner-facing view of the already-sanitized intake snapshot. */
export function readOwnerCalculatorContext(serialized) {
  if (typeof serialized !== "string" || serialized.length > 16000) return null;
  try {
    const source = JSON.parse(serialized);
    if (!source || source.schema !== "ewm-calculator-snapshot/v2" || !source.inputs || typeof source.inputs !== "object" || Array.isArray(source.inputs)) return null;

    const inputs = {};
    for (const [key, [kind, max]] of Object.entries(INPUT_FIELDS)) {
      const value = source.inputs[key];
      if (value === null || value === undefined || value === "") continue;
      if (kind === "text" && typeof value === "string" && value.length <= max) inputs[key] = value;
      if (kind === "number" && typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max) inputs[key] = value;
    }
    if (source.inputs.property_type === "home" && source.inputs.existing_solar === "no") {
    for (const [key, maximum] of [["monthly_usage_kwh", 20000], ["monthly_import_rate_aud_per_kwh", 10]]) {
      const value = source.inputs[key];
      if (value === undefined || value === null) continue;
      if (!Array.isArray(value) || value.length !== 12) continue;
      const profile = value.map(item => typeof item === "number" && Number.isFinite(item) && item >= 0 && item <= maximum ? item : undefined);
      if (profile.every(item => item !== undefined)) inputs[key] = profile;
    }
    }
    if (!Object.keys(inputs).length) return null;

    let estimate = null;
    const rawEstimate = source.estimate;
    if (rawEstimate && rawEstimate.status === "estimate") {
      const annualBill = typeof rawEstimate.annual_bill_aud === "number" && Number.isFinite(rawEstimate.annual_bill_aud) && rawEstimate.annual_bill_aud >= 0 && rawEstimate.annual_bill_aud <= 200000 ? rawEstimate.annual_bill_aud : null;
      const usageRange = safePair(rawEstimate.annual_usage_range_kwh, 10000000);
      const scenarios = Array.isArray(rawEstimate.scenarios) ? rawEstimate.scenarios.slice(0, 3).map(safeScenario).filter(Boolean) : [];
      estimate = { annual_bill_aud: annualBill, annual_usage_range_kwh: usageRange, scenarios };
    }
    return {
      schema: "ewm-calculator-snapshot/v2",
      recorded_at: typeof source.recorded_at === "string" && source.recorded_at.length <= 40 ? source.recorded_at : null,
      inputs,
      estimate,
    };
  } catch {
    return null;
  }
}
