import { monthlyGenerationRange, monthlySolarEnergyFlows, type PriceBenchmark, type PvResource, type QuickSolarInput } from "./solar-model.ts";
import {melbourneDateKey} from "./melbourne-time.mjs";
import { simulateIntervalBatteryDispatch, type IntervalProfile } from "./interval-battery-dispatch.ts";

export type DetailedInput = {
  property_type: QuickSolarInput["property_type"];
  postcode: string;
  bill_total: number;
  bill_days: number;
  kwh_period: number | null;
  tariff_type: string;
  daily_supply_charge: number | null;
  flat_rate: number | null;
  peak_rate: number | null;
  offpeak_rate: number | null;
  controlled_rate: number | null;
  peak_usage_share: number | null;
  controlled_usage_share: number | null;
  demand_charge_aud_per_kw: number | null;
  demand_period: "day" | "month" | "quarter" | "year" | null;
  peak_demand_kw: number | null;
  fit_rate: number | null;
  usage_timing: QuickSolarInput["usage_timing"] | "seasonal";
  existing_solar: "yes" | "no" | "unsure";
  battery_status: "yes" | "no" | "unsure" | null;
  existing_pv_size_kw: number | null;
  existing_pv_generation_kwh: number | null;
  existing_pv_export_kwh: number | null;
  battery_interest: "yes" | "no" | "compare" | "unsure";
  battery_usable_kwh: number | null;
  battery_install_date: string | null;
  battery_quote_aud: number | null;
  solar_replacement_cost_aud?: number | null;
  solar_replacement_year?: number | null;
  battery_replacement_cost_aud?: number | null;
  battery_replacement_year?: number | null;
  interval_profile?: IntervalProfile | null;
  monthly_usage_kwh?: number[] | null;
  monthly_import_rate_aud_per_kwh?: number[] | null;
};

const retailDefault = [0.25, 0.45] as const;
const fitDefault = [0.03, 0.10] as const;
const batteryMaintenanceRate = 0.005;
const supplyDefault = [1.20, 2.50] as const;
const selfUse: Record<DetailedInput["usage_timing"], [number, number]> = {
  daytime: [0.35, 0.60],
  mixed: [0.25, 0.45],
  evening: [0.15, 0.32],
  seasonal: [0.18, 0.50],
  unsure: [0.20, 0.45],
};
const factors = [
  { from: "2026-01-01", to: "2026-04-30", factor: 8.4 },
  { from: "2026-05-01", to: "2026-12-31", factor: 6.8 },
  { from: "2027-01-01", to: "2027-06-30", factor: 5.7 },
  { from: "2027-07-01", to: "2027-12-31", factor: 5.2 },
  { from: "2028-01-01", to: "2028-06-30", factor: 4.6 },
  { from: "2028-07-01", to: "2028-12-31", factor: 4.1 },
  { from: "2029-01-01", to: "2029-06-30", factor: 3.6 },
  { from: "2029-07-01", to: "2029-12-31", factor: 3.1 },
  { from: "2030-01-01", to: "2030-06-30", factor: 2.6 },
  { from: "2030-07-01", to: "2030-12-31", factor: 2.1 },
];

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function roundedHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function priceAtSize(sizeKw: number, benchmark: PriceBenchmark): number {
  if (sizeKw <= 6) return benchmark.six_kw_aud * (0.7 + 0.3 * (sizeKw - 3) / 3);
  return benchmark.six_kw_aud + (benchmark.ten_kw_aud - benchmark.six_kw_aud) * ((sizeKw - 6) / 4);
}

function tariffRange(input: DetailedInput): [number, number] {
  const controlledShare = input.controlled_usage_share ?? 0;
  const remainingShare = 1 - controlledShare;
  const controlledCost = input.controlled_rate === null ? 0 : controlledShare * input.controlled_rate;
  const hasTimeOfUseRates = input.peak_rate !== null && input.offpeak_rate !== null;
  if ((input.tariff_type === "tou" || input.tariff_type === "demand" || input.tariff_type === "business-mixed") && hasTimeOfUseRates) {
    // For mixed business and demand tariffs, use the explicit period rates when
    // present. A flat field can coexist in the form and must not erase them.
    // A known peak share is a share of total billed kWh; otherwise retain a
    // transparent 30–70% range of the usage remaining after controlled load.
    const peakShares = input.peak_usage_share === null
      ? [remainingShare * 0.3, remainingShare * 0.7]
      : [input.peak_usage_share, input.peak_usage_share];
    const costs = peakShares.map(share => controlledCost + input.peak_rate! * share + input.offpeak_rate! * Math.max(0, remainingShare - share));
    const roundRate = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
    return [roundRate(Math.min(...costs)), roundRate(Math.max(...costs))];
  }
  if ((input.tariff_type === "flat" || input.tariff_type === "controlled-load" || input.tariff_type === "demand" || input.tariff_type === "business-mixed") && input.flat_rate !== null) {
    const low = input.flat_rate;
    const high = input.flat_rate;
    if (controlledShare > 0) return [controlledCost + remainingShare * low, controlledCost + remainingShare * high];
    return [low, high];
  }
  if (input.tariff_type === "flat" && input.flat_rate !== null) return [input.flat_rate, input.flat_rate];
  return [...retailDefault];
}

function batteryStcs(usableKwh: number, date: string | null) {
  const installed = date || melbourneDateKey();
  const date_basis = date ? "planned_install_date_entered" as const : "calculator_run_date_assumption" as const;
  const eligibility_note = "This is a schedule illustration only. Eligibility also depends on a new, previously unclaimed battery of 5–100 kWh nominal capacity, installed with new or existing solar PV of no more than 100 kW, an approved battery product, accredited design and installation, and the site's NMI claim history. Only one battery system per NMI is eligible; this STC calculation uses usable capacity and is capped at its first 50 kWh. This calculator cannot verify those conditions or the battery’s nominal capacity; check the Clean Energy Regulator requirements before relying on a certificate value.";
  const eligibility_source_url = "https://cer.gov.au/schemes/renewable-energy-target/small-scale-renewable-energy-scheme/small-scale-renewable-energy-systems/solar-batteries";
  const period = factors.find(item => installed >= item.from && installed <= item.to);
  if (!period) return { date: installed, date_basis, factor: null, estimated_stcs: null, status: "outside_published_schedule" as const, eligibility_note, eligibility_source_url };
  const capacity = Math.min(50, usableKwh);
  const stcs = Math.min(capacity, 14) * period.factor
    + Math.max(0, Math.min(capacity - 14, 14)) * period.factor * 0.60
    + Math.max(0, Math.min(capacity - 28, 22)) * period.factor * 0.15;
  const estimatedStcs = Math.floor(stcs);
  return {
    date: installed,
    date_basis,
    factor: period.factor,
    estimated_stcs: estimatedStcs,
    status: "potential_only" as const,
    eligibility_note,
    eligibility_source_url,
    clearing_house_reference_value_aud_ex_gst: estimatedStcs * 40,
    clearing_house_reference_price_aud_ex_gst: 40,
    clearing_house_reference_url: "https://cer.gov.au/schemes/renewable-energy-target/small-scale-renewable-energy-scheme/small-scale-technology-certificates/buy-and-sell-small-scale-technology-certificates",
    value_is_guaranteed: false,
  };
}


const batteryPriceIndex = {
  source: "Solar Choice Battery Price Index",
  source_url: "https://www.solarchoice.net.au/solar-batteries/price/",
  updated_at: "2026-09-16",
  price_month: "2026-08",
  points: [
    { capacity_kwh: 10, battery_only_aud: 7784, with_inverter_aud: 8284 },
    { capacity_kwh: 20, battery_only_aud: 14972, with_inverter_aud: 15772 },
    { capacity_kwh: 30, battery_only_aud: 22489, with_inverter_aud: 23089 },
    { capacity_kwh: 40, battery_only_aud: 29911, with_inverter_aud: 31111 },
    { capacity_kwh: 50, battery_only_aud: 38534, with_inverter_aud: 40034 },
  ],
} as const;

function batteryMarketPriceReference(usableKwh: number) {
  const points = batteryPriceIndex.points;
  if (!Number.isFinite(usableKwh) || usableKwh < points[0].capacity_kwh || usableKwh > points.at(-1)!.capacity_kwh) return null;
  const upperIndex = points.findIndex(point => point.capacity_kwh >= usableKwh);
  const lower = points[Math.max(0, upperIndex - 1)];
  const upper = points[upperIndex];
  const fraction = upper.capacity_kwh === lower.capacity_kwh
    ? 0
    : (usableKwh - lower.capacity_kwh) / (upper.capacity_kwh - lower.capacity_kwh);
  const interpolate = (key: "battery_only_aud" | "with_inverter_aud") => Math.round(lower[key] + (upper[key] - lower[key]) * fraction);
  return {
    status: "indicative_published_market_average" as const,
    usable_capacity_kwh: usableKwh,
    battery_only_installed_average_aud: interpolate("battery_only_aud"),
    with_inverter_installed_average_aud: interpolate("with_inverter_aud"),
    interpolation_used: lower.capacity_kwh !== upper.capacity_kwh,
    source: batteryPriceIndex.source,
    source_url: batteryPriceIndex.source_url,
    source_updated_at: batteryPriceIndex.updated_at,
    price_month: batteryPriceIndex.price_month,
    includes_gst: true,
    includes_federal_battery_rebate_as_reported_by_source: true,
    benchmark_is_quote: false,
    notes: "Published national average installed prices, not a customer quote or price range. Battery-only assumes a compatible hybrid/battery-ready inverter; the with-inverter figure represents an inverter-inclusive installation. Prices already include the federal battery rebate and GST as reported by the source. Meter work and difficult-site extras may cost more. Do not subtract the rebate again.",
  };
}

function cashflow(
  capex: number,
  annualDirectSaving: number,
  annualExportValue: number,
  annualBill: number,
  annualSupplyCharge: number,
  importTariffGrowth: number,
  annualMaintenanceRate = 0.005,
  annualFeedInTariffChange = 0,
  replacementCost: number | null = null,
  replacementYear: number | null = null,
) {
  const rows = [{ year: 0, annual_bill_aud: Math.round(annualBill), bill_after_solar_aud: Math.round(annualBill), bill_saving: 0, maintenance: 0, replacement_cost: 0, net_cashflow: -capex, cumulative: -capex }];
  let cumulative = -capex;
  for (let year = 1; year <= 10; year++) {
    const degradation = Math.pow(0.995, year - 1);
    const tariffMultiplier = Math.pow(1 + importTariffGrowth, year - 1);
    const feedInMultiplier = Math.pow(1 + annualFeedInTariffChange, year - 1);
    const futureBill = annualSupplyCharge + Math.max(0, annualBill - annualSupplyCharge) * tariffMultiplier;
    const availableBillAboveSupply = Math.max(0, futureBill - annualSupplyCharge);
    const grossSaving = Math.min(availableBillAboveSupply, (annualDirectSaving * tariffMultiplier + annualExportValue * feedInMultiplier) * degradation);
    const maintenance = capex * annualMaintenanceRate;
    const replacement = replacementYear === year ? (replacementCost ?? 0) : 0;
    const net = grossSaving - maintenance - replacement;
    cumulative += net;
    rows.push({ year, annual_bill_aud: Math.round(futureBill), bill_after_solar_aud: Math.round(futureBill - grossSaving), bill_saving: Math.round(grossSaving), maintenance: Math.round(maintenance), replacement_cost: Math.round(replacement), net_cashflow: Math.round(net), cumulative: Math.round(cumulative) });
  }
  return rows;
}

function tenYearSensitivity(capex: number, annualDirectSaving: number, annualExportValue: number, annualBill: number, annualSupplyCharge: number, replacementCost: number | null = null, replacementYear: number | null = null) {
  return [0, 0.02, 0.04].map(annualImportTariffGrowth => {
    const rows = cashflow(capex, annualDirectSaving, annualExportValue, annualBill, annualSupplyCharge, annualImportTariffGrowth, 0.005, 0, replacementCost, replacementYear);
    return {
      annual_import_tariff_growth: annualImportTariffGrowth,
      year_10_net_outcome_aud: rows.at(-1)?.cumulative ?? 0,
    };
  });
}

function investmentSensitivity(
  capex: number,
  directUseKwh: number,
  exportKwh: number,
  generationKwh: number,
  annualUseKwh: number,
  importRate: number,
  fitRate: number,
  annualBill: number,
  annualSupplyCharge: number,
  replacementCost: number | null = null,
  replacementYear: number | null = null,
) {
  const tariffCases = [0, 0.02, 0.04].map(annualImportTariffGrowth => {
    const rows = cashflow(capex, directUseKwh * importRate, exportKwh * fitRate, annualBill, annualSupplyCharge, annualImportTariffGrowth, 0.005, 0, replacementCost, replacementYear);
    return { dimension: "import_tariff_growth", assumption_value: annualImportTariffGrowth, year_10_net_outcome_aud: rows.at(-1)?.cumulative ?? 0 };
  });
  const baselineShare = generationKwh > 0 ? clamp(directUseKwh / generationKwh, 0, 1) : 0;
  const selfUseCases = [-0.1, 0, 0.1].map(change => {
    const assumedShare = clamp(baselineShare + change, 0, 1);
    const assumedDirectUse = Math.min(generationKwh * assumedShare, annualUseKwh);
    const assumedExport = Math.max(0, generationKwh - assumedDirectUse);
    const rows = cashflow(capex, assumedDirectUse * importRate, assumedExport * fitRate, annualBill, annualSupplyCharge, 0.02, 0.005, 0, replacementCost, replacementYear);
    return {
      dimension: "self_consumption",
      assumption_value: change,
      assumed_self_consumption_share: generationKwh > 0 ? assumedDirectUse / generationKwh : 0,
      annual_self_consumption_kwh: Math.round(assumedDirectUse),
      year_10_net_outcome_aud: rows.at(-1)?.cumulative ?? 0,
    };
  });
  const maintenanceCases = [0, 0.005, 0.01].map(annualMaintenanceRate => {
    const rows = cashflow(capex, directUseKwh * importRate, exportKwh * fitRate, annualBill, annualSupplyCharge, 0.02, annualMaintenanceRate, 0, replacementCost, replacementYear);
    return { dimension: "annual_maintenance_rate", assumption_value: annualMaintenanceRate, year_10_net_outcome_aud: rows.at(-1)?.cumulative ?? 0 };
  });
  const feedInCases = [0, -0.02, -0.04].map(annualFeedInTariffChange => {
    const rows = cashflow(capex, directUseKwh * importRate, exportKwh * fitRate, annualBill, annualSupplyCharge, 0.02, 0.005, annualFeedInTariffChange, replacementCost, replacementYear);
    return { dimension: "annual_feed_in_tariff_change", assumption_value: annualFeedInTariffChange, year_10_net_outcome_aud: rows.at(-1)?.cumulative ?? 0 };
  });
  return [...tariffCases, ...selfUseCases, ...maintenanceCases, ...feedInCases];
}

function batteryIncrementalCashflow(
  batteryQuote: number,
  annualAvoidedImportValue: number,
  annualExportOpportunityCost: number,
  importTariffGrowth: number,
  annualFeedInTariffChange = 0,
  replacementCost: number | null = null,
  replacementYear: number | null = null,
  annualMaintenanceRate = batteryMaintenanceRate,
) {
  let cumulative = -batteryQuote;
  const rows = [{ year: 0, capital_cost_aud: Math.round(batteryQuote), bill_saving_aud: 0, maintenance_cost_aud: 0, replacement_cost_aud: 0, net_cashflow_aud: Math.round(-batteryQuote), cumulative_aud: Math.round(-batteryQuote) }];
  for (let year = 1; year <= 10; year++) {
    const degradationProxy = Math.pow(0.995, year - 1);
    const tariffMultiplier = Math.pow(1 + importTariffGrowth, year - 1);
    const feedInMultiplier = Math.pow(1 + annualFeedInTariffChange, year - 1);
    const saving = Math.max(0, annualAvoidedImportValue * tariffMultiplier - annualExportOpportunityCost * feedInMultiplier) * degradationProxy;
    const maintenance = batteryQuote * annualMaintenanceRate;
    const replacement = replacementYear === year ? (replacementCost ?? 0) : 0;
    const net = saving - maintenance - replacement;
    cumulative += net;
    rows.push({ year, capital_cost_aud: 0, bill_saving_aud: Math.round(saving), maintenance_cost_aud: Math.round(maintenance), replacement_cost_aud: Math.round(replacement), net_cashflow_aud: Math.round(net), cumulative_aud: Math.round(cumulative) });
  }
  return rows;
}

export function buildDetailedComparison(input: DetailedInput, resource: PvResource, benchmark: PriceBenchmark) {
  const solarReplacementCost = input.solar_replacement_cost_aud ?? null;
  const solarReplacementYear = input.solar_replacement_year ?? null;
  const batteryReplacementCost = input.battery_replacement_cost_aud ?? null;
  const batteryReplacementYear = input.battery_replacement_year ?? null;
  const invalidReplacement = (cost: number | null, year: number | null) => (cost === null) !== (year === null)
    || (cost !== null && (!Number.isFinite(cost) || cost < 1 || cost > 100000))
    || (year !== null && (!Number.isInteger(year) || year < 1 || year > 10));
  if (invalidReplacement(solarReplacementCost, solarReplacementYear) || invalidReplacement(batteryReplacementCost, batteryReplacementYear)) {
    return { status: "limited" as const, message: "For any replacement you want included, enter both its expected cost and year (1–10), or leave both blank. Only your entered assumption is modeled." };
  }
  const commercialSite = input.property_type === "business" || input.property_type === "farm" || input.property_type === "community";
  const monthlyUsage = input.monthly_usage_kwh ?? null;
  const maximumAnnualProfileKwh = commercialSite ? 1200000 : 100000;
  if (monthlyUsage && (monthlyUsage.length !== 12 || monthlyUsage.some(kwh => !Number.isFinite(kwh) || kwh < 0 || kwh > 100000)
    || monthlyUsage.reduce((sum, kwh) => sum + kwh, 0) < 500
    || monthlyUsage.reduce((sum, kwh) => sum + kwh, 0) > maximumAnnualProfileKwh)) {
    return { status: "limited" as const, message: "Enter 12 complete monthly grid-import values within the supported annual range, or leave the profile blank." };
  }
  const monthlyImportRates = input.monthly_import_rate_aud_per_kwh ?? null;
  if (monthlyImportRates && (monthlyImportRates.length !== 12 || monthlyImportRates.some(rate => !Number.isFinite(rate) || rate < 0 || rate > 10))) {
    return { status: "limited" as const, message: "Enter all 12 effective monthly import rates from your bills, each between $0 and $10/kWh, or leave the seasonal rate profile blank." };
  }
  const seasonalRatesAllowed = (commercialSite && (input.existing_solar === "no" || input.existing_solar === "yes"))
    || (input.property_type === "home" && input.existing_solar === "no");
  if (monthlyImportRates && (!monthlyUsage || monthlyUsage.length !== 12 || !seasonalRatesAllowed)) {
    return { status: "limited" as const, message: "A seasonal import-rate profile needs a matching 12-month grid-import profile. It is supported for a home without existing solar or a commercial bill baseline; no seasonal value is used for an existing-solar home." };
  }
  if (input.existing_solar === "unsure") {
    return { status: "limited" as const, message: "Confirm whether solar is already installed before comparing an upgrade. This calculator will not treat an uncertain existing system as a blank roof." };
  }
  if (input.tariff_type === "business-mixed" && !commercialSite) {
    return { status: "limited" as const, message: "Mixed business tariffs need a bill-backed review of operating hours, demand charges, tariff periods, export limits and site conditions. This residential benchmark cannot give a reliable system price, savings range or payback for a non-residential site." };
  }
  if (input.tariff_type === "controlled-load" && (input.controlled_rate === null || input.controlled_usage_share === null || input.flat_rate === null)) {
    return { status: "limited" as const, message: "Enter the standard usage rate, controlled-load rate and the controlled-load share of billed kWh. Without all three, this calculator cannot reconcile the blended energy price." };
  }
  if ((input.controlled_rate === null) !== (input.controlled_usage_share === null)) {
    return { status: "limited" as const, message: "Enter both the controlled-load rate and its share of billed kWh, or leave both blank. The calculator will not price an unlabelled usage share." };
  }
  if (input.tariff_type === "demand" && (input.kwh_period === null || input.demand_charge_aud_per_kw === null || input.demand_period === null || input.peak_demand_kw === null)) {
    return { status: "limited" as const, message: "Demand tariffs need billed kWh plus the demand rate, billing period and measured billed peak kW. Solar may change peak demand, but this estimate holds demand charges unchanged and makes no demand-savings claim." };
  }
  if (input.tariff_type === "demand" && input.flat_rate === null && (input.peak_rate === null || input.offpeak_rate === null)) {
    return { status: "limited" as const, message: "Enter the flat usage rate or both time-of-use energy rates from the demand tariff bill. The demand component alone cannot value solar energy." };
  }
  if (input.tariff_type === "business-mixed" && input.flat_rate === null && (input.peak_rate === null || input.offpeak_rate === null)) {
    return { status: "limited" as const, message: "Enter the flat rate or both time-of-use energy rates from the business bill before reviewing its baseline." };
  }
  if (input.tariff_type === "business-mixed" && ((input.demand_charge_aud_per_kw !== null || input.demand_period !== null || input.peak_demand_kw !== null) && (input.demand_charge_aud_per_kw === null || input.demand_period === null || input.peak_demand_kw === null))) {
    return { status: "limited" as const, message: "If the business bill includes a demand component, enter its rate, billing period and measured peak kW together. No demand-charge savings will be assumed." };
  }
  const anyDemandInput = input.demand_charge_aud_per_kw !== null || input.demand_period !== null || input.peak_demand_kw !== null;
  const hasCompleteDemandInput = input.demand_charge_aud_per_kw !== null && input.demand_period !== null && input.peak_demand_kw !== null;
  if (anyDemandInput && !hasCompleteDemandInput) {
    return { status: "limited" as const, message: "Enter the demand charge rate, billing period and billed peak demand together, or leave all three blank. No demand-charge savings are estimated." };
  }
  if (input.controlled_usage_share !== null && input.peak_usage_share !== null && input.controlled_usage_share + input.peak_usage_share > 1) {
    return { status: "limited" as const, message: "The peak and controlled-load shares exceed 100% of billed kWh. Check the bill breakdown before relying on a comparison." };
  }
  if (input.tariff_type === "demand") {
    const demandPeriods = { day: 365.25, month: 12, quarter: 4, year: 1 } as const;
    const annualDemandCharge = input.demand_charge_aud_per_kw! * input.peak_demand_kw! * demandPeriods[input.demand_period!];
    if (!Number.isFinite(annualDemandCharge) || annualDemandCharge > input.bill_total * 365.25 / input.bill_days) {
      return { status: "limited" as const, message: "The entered annualized demand charge exceeds the total annualized bill. Check the demand units and billed peak before continuing." };
    }
  }

  const annualBill = input.bill_total * 365.25 / input.bill_days;
  const demandPeriods = { day: 365.25, month: 12, quarter: 4, year: 1 } as const;
  const annualDemandCharge = input.demand_charge_aud_per_kw !== null && input.demand_period !== null && input.peak_demand_kw !== null
    ? input.demand_charge_aud_per_kw * input.peak_demand_kw * demandPeriods[input.demand_period]
    : null;
  const supplyRange: [number, number] = input.daily_supply_charge === null
    ? [...supplyDefault]
    : [input.daily_supply_charge, input.daily_supply_charge];
  const [rateLow, rateHigh] = tariffRange(input);
  const fitRange: [number, number] = input.fit_rate === null ? [...fitDefault] : [input.fit_rate, input.fit_rate];
  if (annualDemandCharge !== null && annualDemandCharge > annualBill) {
    return { status: "limited" as const, message: "The entered annualized demand charge exceeds the total annualized bill. Check the demand units and billed peak before continuing." };
  }
  const knownAnnualUse = input.monthly_usage_kwh
    ? input.monthly_usage_kwh.reduce((sum, monthKwh) => sum + monthKwh, 0)
    : input.kwh_period === null ? null : input.kwh_period * 365.25 / input.bill_days;
  const existingExportKwh = input.existing_solar === "yes" && Number.isFinite(input.existing_pv_export_kwh)
    ? Math.max(0, input.existing_pv_export_kwh!)
    : 0;
  const existingExportCreditRange: [number, number] = [existingExportKwh * fitRange[0], existingExportKwh * fitRange[1]];
  const billAvailableForEnergyLow = annualBill + existingExportCreditRange[0] - supplyRange[1] * 365.25 - (annualDemandCharge ?? 0);
  const billAvailableForEnergyHigh = annualBill + existingExportCreditRange[1] - supplyRange[0] * 365.25 - (annualDemandCharge ?? 0);
  const useLow = knownAnnualUse ?? Math.max(0, billAvailableForEnergyLow) / Math.max(0.01, rateHigh);
  const useHigh = knownAnnualUse ?? Math.max(0, billAvailableForEnergyHigh) / Math.max(0.01, rateLow);
  const seasonalWeightedRate = monthlyImportRates && input.monthly_usage_kwh && knownAnnualUse
    ? input.monthly_usage_kwh.reduce((sum, kwh, index) => sum + kwh * monthlyImportRates[index], 0) / knownAnnualUse
    : null;
  const effectiveMidImportRate = seasonalWeightedRate ?? (rateLow + rateHigh) / 2;
  if (commercialSite) {
    if (knownAnnualUse === null || !input.tariff_type || input.tariff_type === "" || rateLow <= 0 || !Number.isFinite(rateHigh)) {
      return { status: "limited" as const, message: "A commercial bill baseline needs billed kWh, a selected tariff and enough entered energy rates to calculate a blended price. No commercial solar size, price or savings estimate is produced without a site-specific assessment." };
    }
    const annualSupply = (supplyRange[0] + supplyRange[1]) / 2 * 365.25;
    const monthlyEnergyCharge = monthlyImportRates && input.monthly_usage_kwh
      ? input.monthly_usage_kwh.reduce((sum, monthKwh, index) => sum + monthKwh * monthlyImportRates[index], 0)
      : knownAnnualUse * (rateLow + rateHigh) / 2;
    const modeledBill = monthlyEnergyCharge + annualSupply + (annualDemandCharge ?? 0);
    return {
      status: "limited" as const,
      baseline_only: true,
      model_version: "ewm-commercial-bill-baseline-2026-10-28-v2",
      postcode: input.postcode,
      property_type: input.property_type,
      annual_bill_aud: Math.round(annualBill),
      annual_usage_range_kwh: [Math.floor(knownAnnualUse), Math.ceil(knownAnnualUse)],
      modeled_bill_from_usage_aud: Math.round(modeledBill),
      baseline_difference_aud: Math.round(modeledBill - annualBill),
      baseline_confidence: "low",
      baseline_reconciliation: monthlyImportRates
        ? "This bill-only comparison weights the customer-entered 12 monthly grid-import values by the matching effective usage rates, then adds the annual supply charge and any entered demand charge. Check it against the full bill and interval data. No commercial solar system size, price, savings, demand reduction or payback is estimated."
        : "This bill-only comparison uses customer-entered annual kWh, a blended energy-rate range, supply charge and any entered demand charge. Check it against the full bill and interval data. No commercial solar system size, price, savings, demand reduction or payback is estimated.",
      message: "Commercial bill baseline only. A site-specific assessment is needed before estimating solar or battery options. Demand charges are held unchanged; no peak reduction or load shifting is assumed.",
      assumptions: {
        input_tariff_range_aud_per_kwh: [rateLow, rateHigh],
        supply_charge_range_aud_per_day: supplyRange,
        demand_charge_annualized_aud: annualDemandCharge,
        monthly_usage_profile_used: Boolean(monthlyUsage),
        monthly_import_tariff_profile_used: Boolean(monthlyImportRates),
        energy_charge_method: monthlyImportRates ? "sum_of_monthly_kwh_times_matching_effective_rate" : "annual_kwh_times_midpoint_tariff_range",
        demand_charge_savings_modeled: false,
      },
    };
  }
  if (input.existing_solar === "yes") {
    const capacity = input.existing_pv_size_kw;
    const generation = input.existing_pv_generation_kwh;
    const exportKwh = input.existing_pv_export_kwh;
    if (capacity == null || generation == null || exportKwh == null) {
      return { status: "limited" as const, message: "For an existing-solar comparison, add the current panel capacity plus annual generation from the inverter/app and annual solar exports from your electricity bill. These figures let the estimate compare an upgrade with the system you already have." };
    }
    if (capacity <= 0 || capacity >= 10 || generation <= 0 || exportKwh > generation) {
      return { status: "limited" as const, message: "The existing-system figures are outside this residential screening model. Check the capacity, annual generation and export figures, or request a bill-backed review. No upgrade savings or price has been invented." };
    }
    if (!Number.isFinite(annualBill) || annualBill <= 0 || annualBill > 1000000 || useHigh < 100 || !Number.isFinite(useHigh)) {
      return { status: "limited" as const, message: "The bill and usage details do not support a useful upgrade comparison yet. Check the bill period and amount, add billed kWh if shown, or request a personal review." };
    }

    const avgYield = resource.annual_kwh_per_kw;
    const yieldLow = Math.max(0, avgYield - 1.3 * resource.year_to_year_sd_kwh_per_kw) * 0.85;
    const yieldHigh = (avgYield + 1.3 * resource.year_to_year_sd_kwh_per_kw) * 1.15;
    const existingDirect = generation - exportKwh;
    const totalUseLow = useLow + existingDirect;
    const totalUseHigh = useHigh + existingDirect;
    const totalUseMid = (totalUseLow + totalUseHigh) / 2;
    const useTarget = ({ daytime: 0.88, mixed: 0.76, evening: 0.62, seasonal: 0.72, unsure: 0.72 } as const)[input.usage_timing];
    const targetKw = clamp(totalUseMid * useTarget / Math.max(avgYield, 500), 3, 10);
    const totalA = Math.max(roundedHalf(targetKw * 0.82), roundedHalf(capacity + 3));
    let totalB = Math.max(roundedHalf(targetKw * 1.18), totalA + 0.5);
    if (totalB > 10) totalB = 10;
    if (totalA > 10 || totalA - capacity < 3 || totalB <= capacity || totalB <= totalA) {
      return { status: "limited" as const, message: "Your current PV capacity leaves less than the 3 kW minimum covered by this residential installed-price benchmark, or the comparison would exceed its 10 kW range. A bill-backed review is needed for a reliable upgrade size and price." };
    }

    const [selfLow, selfHigh] = selfUse[input.usage_timing];
    const annualSupplyCharge = Math.min(annualBill, (supplyRange[0] + supplyRange[1]) / 2 * 365.25);
    const [rateLow, rateHigh] = tariffRange(input);
    const fitRange: [number, number] = input.fit_rate === null ? [...fitDefault] : [input.fit_rate, input.fit_rate];
    const reconstructedCurrentBillRawRange = knownAnnualUse === null ? null : [
      Math.round(knownAnnualUse * rateLow + supplyRange[0] * 365.25 + (annualDemandCharge ?? 0) - exportKwh * fitRange[1]),
      Math.round(knownAnnualUse * rateHigh + supplyRange[1] * 365.25 + (annualDemandCharge ?? 0) - exportKwh * fitRange[0]),
    ];
    const exportCreditsExceedModeledCharges = reconstructedCurrentBillRawRange?.some(value => value < 0) ?? false;
    const currentBillRange = reconstructedCurrentBillRawRange?.map(value => Math.max(0, value)) ?? null;
    const currentBillMid = currentBillRange === null ? null : Math.round((currentBillRange[0] + currentBillRange[1]) / 2);
    const currentBillDifference = currentBillRange === null ? null : [
      Math.round(currentBillRange[0] - annualBill),
      Math.round(currentBillRange[1] - annualBill),
    ];
    const makeIncrement = (totalSize: number) => {
      const addedSize = Math.round((totalSize - capacity) * 2) / 2;
      const lowFlow = monthlySolarEnergyFlows(addedSize, resource, yieldLow / Math.max(1, avgYield), useLow, selfLow, input.monthly_usage_kwh);
      const midFlow = monthlySolarEnergyFlows(addedSize, resource, 1, (useLow + useHigh) / 2, (selfLow + selfHigh) / 2, input.monthly_usage_kwh);
      const highFlow = monthlySolarEnergyFlows(addedSize, resource, yieldHigh / Math.max(1, avgYield), useHigh, selfHigh, input.monthly_usage_kwh);
      const sumFlow = (rows: typeof midFlow, key: "generation_kwh" | "direct_use_kwh" | "export_kwh") => rows.reduce((sum, month) => sum + month[key], 0);
      const lowDirect = sumFlow(lowFlow, "direct_use_kwh");
      const midDirect = sumFlow(midFlow, "direct_use_kwh");
      const highDirect = sumFlow(highFlow, "direct_use_kwh");
      const lowExport = sumFlow(lowFlow, "export_kwh");
      const midExport = sumFlow(midFlow, "export_kwh");
      const highExport = sumFlow(highFlow, "export_kwh");
      const lowGeneration = sumFlow(lowFlow, "generation_kwh");
      const midGeneration = sumFlow(midFlow, "generation_kwh");
      const highGeneration = sumFlow(highFlow, "generation_kwh");
      const lowSaving = Math.min(Math.max(0, annualBill - supplyRange[1] * 365.25), lowDirect * rateLow + lowExport * fitRange[0]);
      const midSaving = Math.min(Math.max(0, annualBill - annualSupplyCharge), midDirect * ((rateLow + rateHigh) / 2) + midExport * ((fitRange[0] + fitRange[1]) / 2));
      const highSaving = Math.min(Math.max(0, annualBill - supplyRange[0] * 365.25), highDirect * rateHigh + highExport * fitRange[1]);
      const baseCost = priceAtSize(addedSize, benchmark);
      const lowCost = Math.round(baseCost * 0.8);
      const highCost = Math.round(baseCost * 1.25);
      const capexMid = (lowCost + highCost) / 2;
      const savingsLow = Math.floor(Math.min(lowSaving, midSaving, highSaving));
      const savingsHigh = Math.ceil(Math.max(lowSaving, midSaving, highSaving));
      return {
        size_kw: addedSize,
        total_system_size_kw: totalSize,
        generation_range_kwh: [Math.floor(lowGeneration), Math.ceil(highGeneration)],
        monthly_generation_range_kwh: monthlyGenerationRange(addedSize, resource, yieldLow / Math.max(1, avgYield), yieldHigh / Math.max(1, avgYield)),
        monthly_energy_flow_midpoint: midFlow,
        annual_savings_range_aud: [savingsLow, savingsHigh],
        remaining_bill_range_aud: [Math.max(0, Math.round(annualBill - savingsHigh)), Math.max(0, Math.round(annualBill - savingsLow))],
        installed_cost_range_aud: [lowCost, highCost],
        simple_payback_range_years: [savingsHigh > 0 ? Math.round(lowCost / savingsHigh * 10) / 10 : null, savingsLow > 0 ? Math.round(highCost / savingsLow * 10) / 10 : null],
        mid_annual_saving_aud: Math.round(midSaving),
        mid_generation_kwh: Math.round(midGeneration),
        mid_direct_use_kwh: Math.round(midDirect),
        mid_export_kwh: Math.round(midExport),
        mid_capex_aud: Math.round(capexMid),
        cashflows_10_years: cashflow(capexMid, midDirect * ((rateLow + rateHigh) / 2), midExport * ((fitRange[0] + fitRange[1]) / 2), annualBill, annualSupplyCharge, 0.02, 0.005, 0, solarReplacementCost, solarReplacementYear),
        ten_year_sensitivity: tenYearSensitivity(capexMid, midDirect * ((rateLow + rateHigh) / 2), midExport * ((fitRange[0] + fitRange[1]) / 2), annualBill, annualSupplyCharge, solarReplacementCost, solarReplacementYear),
        investment_sensitivity: investmentSensitivity(capexMid, midDirect, midExport, midGeneration, totalUseMid, (rateLow + rateHigh) / 2, (fitRange[0] + fitRange[1]) / 2, annualBill, annualSupplyCharge, solarReplacementCost, solarReplacementYear),
      };
    };
    const optionA = makeIncrement(totalA);
    const optionB = makeIncrement(totalB);
    const noChange = { name: "Keep current supply and equipment", installed_cost_aud: 0, annual_bill_aud: Math.round(annualBill), cashflows_10_years: cashflow(0, 0, 0, annualBill, annualSupplyCharge, 0.02) };
    let battery: Record<string, unknown> = { status: "not_requested", message: "No battery comparison requested." };
    let batteryIntervalCaptureRange: [number, number] | null = null;
    let batteryIntervalCoverageDays: number | null = null;
    if (input.battery_interest !== "no") {
      if (input.battery_status === "yes") {
        battery = {
          status: "already_installed",
          message: "A battery is already recorded at this site. This comparison does not add a second battery or estimate battery optimisation without its interval charge/discharge history.",
        };
      } else if (input.battery_status !== "no") {
        battery = {
          status: "more_information_needed",
          market_price_reference: input.battery_usable_kwh !== null ? batteryMarketPriceReference(input.battery_usable_kwh) : null,
          message: "Confirm that no battery is currently installed and enter the proposed usable capacity before comparing a battery with this existing solar system.",
        };
      } else if (input.battery_usable_kwh === null || input.battery_usable_kwh < 5 || input.battery_usable_kwh > 50) {
        battery = {
          status: "more_information_needed",
          message: "Enter a proposed usable battery capacity from 5–50 kWh. A battery quote, interval data, inverter compatibility and export limits are still needed for a design or reliable payback.",
        };
      } else {
        const capacity = input.battery_usable_kwh;
        const roundTripEfficiency = 0.90;
        const annualThroughputLimit = capacity * 250;
        const chargeableExportShares = [0.25, 0.45, 0.65] as const;
        const gridImportRange = [useLow, (useLow + useHigh) / 2, useHigh] as const;
        const tariffRangeForBattery = [rateLow, (rateLow + rateHigh) / 2, rateHigh] as const;
        const fitRangeForBattery = [fitRange[1], (fitRange[0] + fitRange[1]) / 2, fitRange[0]] as const;
        const intervalDispatch = input.interval_profile
          ? simulateIntervalBatteryDispatch(input.interval_profile, capacity, tariffRangeForBattery, fitRangeForBattery)
          : null;
        const batteryCases = intervalDispatch
          ? intervalDispatch.cases
          : chargeableExportShares.map((share, index) => {
            const chargeKwh = Math.min(exportKwh * share, annualThroughputLimit, gridImportRange[index] / roundTripEfficiency);
            const deliveredKwh = chargeKwh * roundTripEfficiency;
            const avoidedImportValue = deliveredKwh * tariffRangeForBattery[index];
            const exportOpportunityCost = chargeKwh * fitRangeForBattery[index];
            return {
              charge_kwh: chargeKwh,
              delivered_kwh: deliveredKwh,
              avoided_import_value_aud: avoidedImportValue,
              export_opportunity_cost_aud: exportOpportunityCost,
              annual_saving_aud: Math.max(0, avoidedImportValue - exportOpportunityCost),
              captured_export_fraction: share,
            };
          });
        if (intervalDispatch) {
          batteryIntervalCaptureRange = [
            Math.min(...intervalDispatch.cases.map(item => item.captured_export_fraction)),
            Math.max(...intervalDispatch.cases.map(item => item.captured_export_fraction)),
          ];
          batteryIntervalCoverageDays = intervalDispatch.coverage_days;
        }
        const incrementalLow = Math.min(...batteryCases.map(item => item.annual_saving_aud));
        const incrementalMid = batteryCases[1].annual_saving_aud;
        const incrementalHigh = Math.max(...batteryCases.map(item => item.annual_saving_aud));
        const batteryQuote = input.battery_quote_aud;
        const annualBatteryMaintenance = batteryQuote === null ? 0 : batteryQuote * batteryMaintenanceRate;
        const payback = (saving: number) => {
          const netAnnualSaving = saving - annualBatteryMaintenance;
          if (batteryQuote === null || netAnnualSaving <= 0) return null;
          const years = batteryQuote / netAnnualSaving;
          return years <= 100 ? Math.round(years * 10) / 10 : null;
        };
        const certificate = batteryStcs(capacity, input.battery_install_date);
        battery = {
          status: "indicative_energy_comparison",
          reference_scenario_label: "your current solar system",
          usable_capacity_kwh: capacity,
          round_trip_efficiency_assumption: roundTripEfficiency,
          annual_full_equivalent_cycles_cap: 250,
          chargeable_existing_exports_fraction_range: intervalDispatch ? batteryIntervalCaptureRange : [chargeableExportShares[0], chargeableExportShares[2]],
          interval_data_used: intervalDispatch !== null,
          interval_data_coverage_days: intervalDispatch?.coverage_days ?? null,
          interval_data_minutes: intervalDispatch?.interval_minutes ?? null,
          assumed_battery_power_limit_kw: intervalDispatch?.power_limit_kw ?? null,
          annual_charge_energy_range_kwh: [Math.floor(batteryCases[0].charge_kwh), Math.ceil(batteryCases[2].charge_kwh)],
          annual_delivered_energy_range_kwh: [Math.floor(batteryCases[0].delivered_kwh), Math.ceil(batteryCases[2].delivered_kwh)],
          incremental_annual_savings_range_aud: [Math.floor(incrementalLow), Math.ceil(incrementalHigh)],
          incremental_annual_savings_mid_aud: Math.round(incrementalMid),
          incremental_cashflows_10_years: batteryQuote !== null
            ? batteryIncrementalCashflow(batteryQuote, batteryCases[1].avoided_import_value_aud, batteryCases[1].export_opportunity_cost_aud, 0.02, 0, batteryReplacementCost, batteryReplacementYear)
            : null,
          incremental_ten_year_sensitivity: batteryQuote !== null ? [0, 0.02, 0.04].map(annualImportTariffGrowth => {
            const rows = batteryIncrementalCashflow(batteryQuote, batteryCases[1].avoided_import_value_aud, batteryCases[1].export_opportunity_cost_aud, annualImportTariffGrowth, 0, batteryReplacementCost, batteryReplacementYear);
            return { annual_import_tariff_growth: annualImportTariffGrowth, year_10_incremental_outcome_aud: rows.at(-1)?.cumulative_aud ?? 0 };
          }) : null,
          incremental_feed_in_sensitivity: batteryQuote !== null ? [0, -0.02, -0.04].map(annualFeedInTariffChange => {
            const rows = batteryIncrementalCashflow(batteryQuote, batteryCases[1].avoided_import_value_aud, batteryCases[1].export_opportunity_cost_aud, 0.02, annualFeedInTariffChange, batteryReplacementCost, batteryReplacementYear);
            return { annual_feed_in_tariff_change: annualFeedInTariffChange, year_10_incremental_outcome_aud: rows.at(-1)?.cumulative_aud ?? 0 };
          }) : null,
          installed_cost_aud: batteryQuote,
          annual_maintenance_rate_assumption: batteryMaintenanceRate,
          annual_maintenance_cost_assumption_aud: batteryQuote === null ? null : Math.round(annualBatteryMaintenance),
          incremental_net_annual_savings_range_aud: batteryQuote === null ? null : [Math.floor(incrementalLow - annualBatteryMaintenance), Math.ceil(incrementalHigh - annualBatteryMaintenance)],
          incremental_net_annual_savings_mid_aud: batteryQuote === null ? null : Math.round(incrementalMid - annualBatteryMaintenance),
          market_price_reference: batteryMarketPriceReference(capacity),
          simple_incremental_payback_years: batteryQuote !== null
            ? [payback(Math.max(incrementalLow, incrementalMid, incrementalHigh)), payback(Math.min(incrementalLow, incrementalMid, incrementalHigh))]
            : null,
          potential_stcs: certificate,
          message: intervalDispatch
            ? `Uses supplied ${intervalDispatch.interval_minutes}-minute import/export intervals covering ${Math.round(intervalDispatch.coverage_days)} days, annualized to 365.25 days. Dispatch uses a ${Number(intervalDispatch.power_limit_kw.toFixed(1))} kW assumed power limit, 90% round-trip efficiency and a 250-cycle annual cap; simultaneous interval import/export is netted. Inverter compatibility, export limits, actual battery controls, backup needs and installer checks remain unverified. Battery values use the entered or assumed blended import and feed-in rates; time-of-use windows and demand-charge changes are not modeled. A quote is needed for payback; this is not a design or recommendation.`
            : "Indicative battery-only screening against your existing solar exports. Because hourly import/export data and inverter/export limits were not provided, it uses a broad 25–65% export-capture range, a 90% round-trip efficiency and at most 250 equivalent full cycles per year. Replace these assumptions with interval data and installer checks before relying on the result. A quote is needed for payback; this is not a design or recommendation.",
        };
      }
    }
    return {
      status: "estimate" as const,
      model_version: "ewm-existing-pv-incremental-pvgis-2026-10-28-v10",
      postcode: input.postcode,
      property_type: input.property_type,
      benchmark_city: benchmark.city,
      annual_bill_aud: Math.round(annualBill),
      annual_usage_range_kwh: [Math.floor(totalUseLow), Math.ceil(totalUseHigh)],
      baseline_mode: knownAnnualUse === null ? "bill_reconciled_estimate" : "billed_usage_plus_existing_pv_self_use",
      baseline_confidence: "low",
      modeled_bill_from_usage_aud: currentBillMid,
      modeled_bill_range_aud: currentBillRange,
      baseline_difference_aud: currentBillDifference === null ? null : Math.round((currentBillDifference[0] + currentBillDifference[1]) / 2),
      baseline_difference_range_aud: currentBillDifference,
      baseline_export_credits_exceed_modeled_charges: exportCreditsExceedModeledCharges,
      baseline_reconciliation: currentBillRange === null
        ? "The supplied bill is the current baseline and already reflects any solar export credits. Without billed grid-import kWh, an exact import-rate and export-credit reconciliation cannot be separated from that bill. For gross-use sizing only, the estimate adds back an entered or default feed-in range against the entered exports and subtracts known supply and demand charges; inferred usage remains low-confidence. New PV savings are incremental and capped at the bill above supply charges."
        : exportCreditsExceedModeledCharges
          ? "The reconstructed current-bill range uses billed grid imports, entered or default supply and energy-rate ranges, any entered demand charge, and existing export revenue. Export credits exceed modeled charges in at least one case, so the displayed bill range is floored at $0; retailer credit carry-forward or payment rules are not modeled. The supplied bill remains the comparison baseline. Check values against the complete bill and inverter report."
          : "The reconstructed current-bill range uses billed grid imports, entered or default supply and energy-rate ranges, any entered demand charge, and subtracts existing export revenue using the entered or default feed-in range. The supplied bill remains the comparison baseline; other charges, credits and seasonality can explain differences. New PV savings are incremental and capped above supply charges. Check all values against the complete bill and inverter report.",
      scenarios: [
        { name: "No change", status: "baseline", annual_bill_aud: Math.round(annualBill), installed_cost_aud: 0, annual_savings_aud: 0, cashflows_10_years: noChange.cashflows_10_years },
        { name: "Solar option A", status: "estimate", ...optionA },
        { name: "Solar option B", status: "estimate", ...optionB },
      ],
      battery,
      resource,
      assumptions: {
        existing_pv_size_kw: capacity,
        existing_pv_battery_status: input.battery_status,
        battery_comparison_uses_existing_exports: input.battery_interest !== "no" && input.battery_status === "no" && input.battery_usable_kwh !== null,
        battery_export_capture_fraction_range: input.battery_interest !== "no" && input.battery_status === "no" && input.battery_usable_kwh !== null
          ? (batteryIntervalCaptureRange ?? [0.25, 0.65]) : null,
        battery_interval_data_used: batteryIntervalCaptureRange !== null,
        battery_interval_data_coverage_days: batteryIntervalCoverageDays,
        battery_round_trip_efficiency: 0.90,
        battery_annual_full_equivalent_cycles_cap: 250,
        existing_pv_generation_kwh: generation,
        existing_pv_export_kwh: exportKwh,
        existing_pv_self_consumption_kwh: existingDirect,
        input_tariff_range_aud_per_kwh: [rateLow, rateHigh],
        peak_usage_share: input.peak_usage_share,
        controlled_usage_share: input.controlled_usage_share,
        demand_charge_annualized_aud: annualDemandCharge,
        demand_charge_savings_modeled: false,
        demand_charge_is_included_in_total_bill_baseline: true,
        supply_charge_range_aud_per_day: supplyRange,
        feed_in_range_aud_per_kwh: fitRange,
        existing_export_credit_range_aud: [Math.round(exportKwh * fitRange[0]), Math.round(exportKwh * fitRange[1])],
        baseline_reconciliation_subtracts_existing_export_credit: true,
        self_consumption_fraction_range: [selfLow, selfHigh],
        monthly_load_profile_assumption: input.monthly_usage_kwh ? "customer_entered_monthly_grid_import_profile" : "annual_use_evenly_distributed_by_month",
        incremental_generation_uses_local_pvgis_range: true,
        installed_price_adjustment: [0.8, 1.25],
        installed_price_reference_date: "2026-09-01",
        installed_price_includes_gst: true,
        annual_generation_degradation: 0.005,
        annual_import_tariff_increase: 0.02,
        tariff_sensitivity_scenarios: [0, 0.02, 0.04],
        annual_maintenance_allowance_fraction_of_midpoint_capex: 0.005,
        roof_orientation_shade_inverter_export_limits_and_interval_load_verified: false,
      },
    };
  }
  if (!Number.isFinite(annualBill) || annualBill <= 0 || annualBill > 1000000 || useHigh < 100 || !Number.isFinite(useHigh)) {
    return { status: "limited" as const, message: "The bill and usage details do not support a useful comparison yet. Check the bill period and amount, add billed kWh if shown, or request a personal review." };
  }

  const avgYield = resource.annual_kwh_per_kw;
  const yieldLow = Math.max(0, avgYield - 1.3 * resource.year_to_year_sd_kwh_per_kw) * 0.85;
  const yieldHigh = (avgYield + 1.3 * resource.year_to_year_sd_kwh_per_kw) * 1.15;
  const usageMid = (useLow + useHigh) / 2;
  const useTarget = ({ daytime: 0.88, mixed: 0.76, evening: 0.62, seasonal: 0.72, unsure: 0.72 } as const)[input.usage_timing];
  const targetKw = clamp(usageMid * useTarget / Math.max(avgYield, 500), 3, 10);
  const sizeA = clamp(roundedHalf(targetKw * 0.82), 3, 10);
  let sizeB = clamp(roundedHalf(targetKw * 1.18), 3, 10);
  if (sizeB <= sizeA) sizeB = Math.min(10, sizeA + 0.5);
  if (sizeB <= sizeA) sizeB = Math.max(3, sizeA - 0.5);
  const [selfLow, selfHigh] = selfUse[input.usage_timing];

  const savings = (size: number, yieldValue: number, use: number, selfShare: number, rate: number, fit: number, supply: number) => {
    const seasonalFlow = monthlySolarEnergyFlows(size, resource, yieldValue / Math.max(1, avgYield), use, selfShare, input.monthly_usage_kwh);
    const generation = seasonalFlow.reduce((sum, month) => sum + month.generation_kwh, 0);
    const directUse = seasonalFlow.reduce((sum, month) => sum + month.direct_use_kwh, 0);
    const exportKwh = seasonalFlow.reduce((sum, month) => sum + month.export_kwh, 0);
    const directValue = monthlyImportRates
      ? seasonalFlow.reduce((sum, month, index) => sum + month.direct_use_kwh * monthlyImportRates[index], 0)
      : directUse * rate;
    const exportValue = exportKwh * fit;
    const raw = directValue + exportValue;
    return { generation, directUse, exportKwh, directValue, exportValue, annualSaving: Math.min(Math.max(0, annualBill - supply * 365.25), Math.max(0, raw)) };
  };
  const system = (size: number) => {
    const low = savings(size, yieldLow, useLow, selfLow, rateLow, fitRange[0], supplyRange[1]);
    const mid = savings(size, avgYield, usageMid, (selfLow + selfHigh) / 2, (rateLow + rateHigh) / 2, (fitRange[0] + fitRange[1]) / 2, (supplyRange[0] + supplyRange[1]) / 2);
    const high = savings(size, yieldHigh, useHigh, selfHigh, rateHigh, fitRange[1], supplyRange[0]);
    const baseCost = priceAtSize(size, benchmark);
    const lowCost = Math.round(baseCost * 0.8);
    const highCost = Math.round(baseCost * 1.25);
    const savingsLow = Math.floor(Math.min(low.annualSaving, mid.annualSaving, high.annualSaving));
    const savingsHigh = Math.ceil(Math.max(low.annualSaving, mid.annualSaving, high.annualSaving));
    const capexMid = (lowCost + highCost) / 2;
    const annualSupplyCharge = Math.min(annualBill, (supplyRange[0] + supplyRange[1]) / 2 * 365.25);
    return {
      size_kw: size,
      generation_range_kwh: [Math.floor(size * yieldLow), Math.ceil(size * yieldHigh)],
      monthly_generation_range_kwh: monthlyGenerationRange(size, resource, yieldLow / Math.max(1, avgYield), yieldHigh / Math.max(1, avgYield)),
      monthly_energy_flow_midpoint: monthlySolarEnergyFlows(size, resource, 1, usageMid, (selfLow + selfHigh) / 2, input.monthly_usage_kwh),
      annual_savings_range_aud: [savingsLow, savingsHigh],
      remaining_bill_range_aud: [Math.max(0, Math.round(annualBill - savingsHigh)), Math.max(0, Math.round(annualBill - savingsLow))],
      installed_cost_range_aud: [lowCost, highCost],
      simple_payback_range_years: [savingsHigh > 0 ? Math.round(lowCost / savingsHigh * 10) / 10 : null, savingsLow > 0 ? Math.round(highCost / savingsLow * 10) / 10 : null],
      mid_annual_saving_aud: Math.round(mid.annualSaving),
      mid_generation_kwh: Math.round(mid.generation),
      mid_direct_use_kwh: Math.round(mid.directUse),
      mid_export_kwh: Math.round(mid.exportKwh),
      mid_capex_aud: Math.round(capexMid),
      cashflows_10_years: cashflow(capexMid, mid.directValue, mid.exportValue, annualBill, annualSupplyCharge, 0.02, 0.005, 0, solarReplacementCost, solarReplacementYear),
      ten_year_sensitivity: tenYearSensitivity(capexMid, mid.directValue, mid.exportValue, annualBill, annualSupplyCharge, solarReplacementCost, solarReplacementYear),
      investment_sensitivity: investmentSensitivity(capexMid, mid.directUse, mid.exportKwh, mid.generation, usageMid, effectiveMidImportRate, (fitRange[0] + fitRange[1]) / 2, annualBill, annualSupplyCharge, solarReplacementCost, solarReplacementYear),
    };
  };

  const optionA = system(sizeA);
  const optionB = system(sizeB);
  const annualSupplyCharge = Math.min(annualBill, (supplyRange[0] + supplyRange[1]) / 2 * 365.25);
  const noChange = { name: "Keep current supply and equipment", installed_cost_aud: 0, annual_bill_aud: Math.round(annualBill), cashflows_10_years: cashflow(0, 0, 0, annualBill, annualSupplyCharge, 0.02) };
  let battery: Record<string, unknown> = {
    status: "not_requested",
    message: "No battery comparison requested.",
  };
  if (input.battery_interest === "yes" || input.battery_interest === "compare") {
    if (!input.battery_usable_kwh || input.battery_usable_kwh < 5 || input.battery_usable_kwh > 50) {
      battery = { status: "more_information_needed", message: "Enter a proposed usable battery capacity (5–50 kWh) to compare its possible bill impact. A battery quote, interval use, inverter and export-limit details are still needed for payback or design." };
    } else {
      const capacity = input.battery_usable_kwh;
      const rte = 0.90;
      const maxAnnualCharge = capacity * 250;
      const batterySaving = (yieldValue: number, use: number, directShare: number, rate: number, fit: number) => {
        const monthlyDays = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        const monthlyFlow = monthlySolarEnergyFlows(
          sizeA,
          resource,
          yieldValue / Math.max(1, avgYield),
          use,
          directShare,
          input.monthly_usage_kwh,
        );
        let charge = 0;
        let delivered = 0;
        let avoidedImportValue = 0;
        for (const [index, month] of monthlyFlow.entries()) {
          const monthlyUse = input.monthly_usage_kwh?.[index] ?? use / 12;
          const residualImport = Math.max(0, monthlyUse - month.direct_use_kwh);
          const monthChargeLimit = maxAnnualCharge * monthlyDays[index] / 365.25;
          const monthCharge = Math.min(month.export_kwh, residualImport / rte, monthChargeLimit);
          charge += monthCharge;
          delivered += monthCharge * rte;
          avoidedImportValue += monthCharge * rte * (monthlyImportRates?.[index] ?? rate);
        }
        const exportOpportunityCost = charge * fit;
        return { charge, delivered, avoidedImportValue, exportOpportunityCost, netSaving: Math.max(0, avoidedImportValue - exportOpportunityCost) };
      };
      const lowComponents = batterySaving(yieldLow, useLow, selfLow, rateLow, fitRange[1]);
      const highComponents = batterySaving(yieldHigh, useHigh, selfHigh, rateHigh, fitRange[0]);
      const midComponents = batterySaving(avgYield, usageMid, (selfLow + selfHigh) / 2, (rateLow + rateHigh) / 2, (fitRange[0] + fitRange[1]) / 2);
      const incrementalLow = lowComponents.netSaving;
      const incrementalHigh = highComponents.netSaving;
      const batterySensitivity = input.battery_quote_aud ? [0, 0.02, 0.04].map(annualImportTariffGrowth => {
        const rows = batteryIncrementalCashflow(input.battery_quote_aud!, midComponents.avoidedImportValue, midComponents.exportOpportunityCost, annualImportTariffGrowth, 0, batteryReplacementCost, batteryReplacementYear);
        return { annual_import_tariff_growth: annualImportTariffGrowth, year_10_incremental_outcome_aud: rows.at(-1)?.cumulative_aud ?? 0 };
      }) : null;
      const batteryFeedInSensitivity = input.battery_quote_aud ? [0, -0.02, -0.04].map(annualFeedInTariffChange => {
        const rows = batteryIncrementalCashflow(input.battery_quote_aud!, midComponents.avoidedImportValue, midComponents.exportOpportunityCost, 0.02, annualFeedInTariffChange, batteryReplacementCost, batteryReplacementYear);
        return { annual_feed_in_tariff_change: annualFeedInTariffChange, year_10_incremental_outcome_aud: rows.at(-1)?.cumulative_aud ?? 0 };
      }) : null;
      const annualBatteryMaintenance = input.battery_quote_aud ? input.battery_quote_aud * batteryMaintenanceRate : 0;
      const batteryPayback = (saving: number) => {
        const netAnnualSaving = saving - annualBatteryMaintenance;
        if (!input.battery_quote_aud || netAnnualSaving <= 0) return null;
        const years = input.battery_quote_aud / netAnnualSaving;
        return years <= 100 ? Math.round(years * 10) / 10 : null;
      };
      const certificate = batteryStcs(capacity, input.battery_install_date);
      battery = {
        status: "indicative_energy_comparison",
        usable_capacity_kwh: capacity,
        reference_solar_size_kw: sizeA,
        incremental_annual_savings_range_aud: [Math.floor(Math.min(incrementalLow, midComponents.netSaving, incrementalHigh)), Math.ceil(Math.max(incrementalLow, midComponents.netSaving, incrementalHigh))],
        incremental_annual_savings_mid_aud: Math.round(midComponents.netSaving),
        annual_charge_energy_range_kwh: [Math.floor(Math.min(lowComponents.charge, midComponents.charge, highComponents.charge)), Math.ceil(Math.max(lowComponents.charge, midComponents.charge, highComponents.charge))],
        annual_delivered_energy_range_kwh: [Math.floor(Math.min(lowComponents.delivered, midComponents.delivered, highComponents.delivered)), Math.ceil(Math.max(lowComponents.delivered, midComponents.delivered, highComponents.delivered))],
        monthly_energy_match_assumption: input.monthly_usage_kwh
          ? "customer_entered_monthly_grid_import_profile"
          : "even_monthly_grid_import_assumption",
        incremental_cashflows_10_years: input.battery_quote_aud
          ? batteryIncrementalCashflow(input.battery_quote_aud, midComponents.avoidedImportValue, midComponents.exportOpportunityCost, 0.02, 0, batteryReplacementCost, batteryReplacementYear)
          : null,
        incremental_ten_year_sensitivity: batterySensitivity,
        incremental_feed_in_sensitivity: batteryFeedInSensitivity,
        installed_cost_aud: input.battery_quote_aud,
        annual_maintenance_rate_assumption: batteryMaintenanceRate,
        annual_maintenance_cost_assumption_aud: input.battery_quote_aud ? Math.round(annualBatteryMaintenance) : null,
        incremental_net_annual_savings_range_aud: input.battery_quote_aud ? [Math.floor(Math.min(incrementalLow, midComponents.netSaving, incrementalHigh) - annualBatteryMaintenance), Math.ceil(Math.max(incrementalLow, midComponents.netSaving, incrementalHigh) - annualBatteryMaintenance)] : null,
        incremental_net_annual_savings_mid_aud: input.battery_quote_aud ? Math.round(midComponents.netSaving - annualBatteryMaintenance) : null,
        market_price_reference: batteryMarketPriceReference(capacity),
        simple_incremental_payback_years: input.battery_quote_aud
          ? [batteryPayback(Math.max(incrementalLow, incrementalHigh)), batteryPayback(Math.min(incrementalLow, incrementalHigh))]
          : null,
        round_trip_efficiency_assumption: rte,
        maximum_equivalent_full_cycles_per_year_assumption: 250,
        potential_stcs: certificate,
        message: input.battery_quote_aud
          ? "This is an indicative monthly seasonal energy screen against the same solar-only option. Each month’s estimated PV surplus is matched only against that month’s residual grid imports, using the entered monthly grid-import profile when supplied or an even monthly use assumption otherwise. It applies 90% round-trip efficiency and a 250-cycle annual cap apportioned across the months. It does not model within-day timing, battery power, controls, time-of-use dispatch, actual fade, or installer compatibility. The 10-year view subtracts the entered quote, applies an illustrative 0.5% annual maintenance allowance, includes any entered replacement cost/year and tariff sensitivities, and uses a 0.5% annual energy-degradation proxy. Unentered battery replacement, finance, tax and actual capacity fade are excluded. A written quote and interval data are needed for a reliable value and payback; this is not a design, rebate confirmation or guarantee. No certificate value is deducted from the system cost."
          : "This is an indicative monthly seasonal energy screen against the same solar-only option. Each month’s estimated PV surplus is matched only against that month’s residual grid imports, using the entered monthly grid-import profile when supplied or an even monthly use assumption otherwise. It applies 90% round-trip efficiency and a 250-cycle annual cap apportioned across the months. It does not model within-day timing, battery power, controls, time-of-use dispatch, actual fade, or installer compatibility; interval data and a written quote are needed for a reliable value and payback. It is not a design, confirmed rebate, payback guarantee or battery recommendation. No certificate value is deducted from the system cost.",
      };
    }
  }

  const baselineRate = effectiveMidImportRate;
  const baselineSupply = (supplyRange[0] + supplyRange[1]) / 2;
  const modeledEnergyCost = monthlyImportRates && input.monthly_usage_kwh
    ? input.monthly_usage_kwh.reduce((sum, kwh, index) => sum + kwh * monthlyImportRates[index], 0)
    : knownAnnualUse === null ? null : knownAnnualUse * baselineRate;
  const modeledBill = modeledEnergyCost === null ? null : modeledEnergyCost + baselineSupply * 365.25 + (annualDemandCharge ?? 0);
  const difference = modeledBill === null || monthlyImportRates ? null : modeledBill - annualBill;
  const baselineDifferenceIsMaterial = difference !== null && Math.abs(difference) > Math.max(100, annualBill * 0.1);
  const baselineReconciliation = monthlyImportRates
    ? "This estimate weights 12 customer-entered monthly effective import rates by the matching 12-month grid-import profile. The supplied bill is annualized separately from its entered bill period, so a difference can reflect seasonal bills; export rates and other charges still need review."
    : difference === null
    ? "Billed usage was not entered; annual use was inferred from tariff and supply-charge assumptions. This is not a bill-component reconciliation; seasonal tariff changes are not modeled."
    : baselineDifferenceIsMaterial
      ? "The entered bill, kWh, available tariff rates, supply charge and any entered demand charge differ by more than $100 or 10%. Check feed-in credits, tariff-period shares, controlled-load usage, demand units, seasonal rate changes or other charges."
      : "The bill is within $100 or 10% of a simple arithmetic check using entered kWh, available tariff rates, supply charge and any entered demand charge. This does not verify seasonal tariff changes, interval timing or every bill component.";
  const confidence = knownAnnualUse !== null && input.bill_days >= 330 && input.tariff_type === "flat" && input.flat_rate !== null
    ? "medium"
    : "low";
  return {
    status: "estimate" as const,
    model_version: "ewm-detailed-pvgis-monthly-seasonal-tariff-2026-10-28-v10",
    postcode: input.postcode,
    property_type: input.property_type,
    benchmark_city: benchmark.city,
    annual_bill_aud: Math.round(annualBill),
    annual_usage_range_kwh: [Math.floor(useLow), Math.ceil(useHigh)],
    baseline_mode: knownAnnualUse === null ? "bill_reconciled_estimate" : "billed_usage",
    baseline_confidence: confidence,
    modeled_bill_from_usage_aud: modeledBill === null ? null : Math.round(modeledBill),
    baseline_difference_aud: difference === null ? null : Math.round(difference),
    baseline_reconciliation: baselineReconciliation,
    scenarios: [
      { name: "No change", status: "baseline", annual_bill_aud: Math.round(annualBill), installed_cost_aud: 0, annual_savings_aud: 0, cashflows_10_years: noChange.cashflows_10_years },
      { name: "Solar option A", status: "estimate", ...optionA },
      { name: "Solar option B", status: "estimate", ...optionB },
    ],
    battery,
    resource,
    assumptions: {
      input_tariff_range_aud_per_kwh: [rateLow, rateHigh],
      peak_usage_share: input.peak_usage_share,
      controlled_usage_share: input.controlled_usage_share,
      demand_charge_annualized_aud: annualDemandCharge,
      demand_charge_savings_modeled: false,
      demand_charge_is_included_in_total_bill_baseline: true,
      supply_charge_range_aud_per_day: supplyRange,
      feed_in_range_aud_per_kwh: fitRange,
      self_consumption_fraction_range: [selfLow, selfHigh],
      monthly_load_profile_assumption: input.monthly_usage_kwh ? "customer_entered_monthly_grid_import_profile" : "annual_use_evenly_distributed_by_month",
      monthly_import_tariff_profile_used: Boolean(monthlyImportRates),
      energy_weighted_monthly_import_rate_aud_per_kwh: seasonalWeightedRate,
      installed_price_adjustment: [0.8, 1.25],
      installed_price_reference_date: "2026-09-01",
      installed_price_includes_gst: true,
      federal_solar_stc_treatment: "market benchmark may already reflect certificate discounting; no separate STC discount is added",
      state_or_local_incentives_included: false,
      annual_generation_degradation: 0.005,
      annual_import_tariff_increase: 0.02,
      tariff_sensitivity_scenarios: [0, 0.02, 0.04],
      export_tariff_change_scenarios: [0, -0.02, -0.04],
      annual_maintenance_allowance_fraction_of_midpoint_capex: 0.005,
      replacements_within_ten_years: solarReplacementCost === null && batteryReplacementCost === null
        ? "not entered; no replacement costs are included"
        : "entered costs and years included in the relevant cashflows; not independently verified",
      solar_replacement_cost_aud: solarReplacementCost,
      solar_replacement_year: solarReplacementYear,
      battery_replacement_cost_aud: batteryReplacementCost,
      battery_replacement_year: batteryReplacementYear,
      roof_orientation_shade_inverter_export_and_interval_load_verified: false,
    },
  };
}



