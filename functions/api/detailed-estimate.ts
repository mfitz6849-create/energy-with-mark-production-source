import type { Env } from "../_auth";
import { POSTCODE_CENTROIDS } from "../postcode-centroids";
import { type DetailedInput, buildDetailedComparison } from "../detailed-model";
import { validateIntervalProfile, type IntervalProfile } from "../interval-battery-dispatch.ts";
import { buildIncentiveGuidance } from "../incentives.js";
import { cityBenchmarks, fetchSolarResource } from "./solar-estimate";
import { nearestBenchmark } from "../solar-model";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const properties = new Set(["home", "apartment", "business", "farm", "community"]);
const tariffs = new Set(["", "flat", "tou", "controlled-load", "demand", "business-mixed"]);
const usages = new Set(["daytime", "mixed", "evening", "seasonal", "unsure"]);

function finiteOrNull(value: unknown, min: number, max: number): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined;
}

function readInput(body: unknown, intervalProfile: IntervalProfile | null = null): DetailedInput | null {
  if (!body || typeof body !== "object") return null;
  const value = body as Record<string, unknown>;
  let monthlyUsageKwh: number[] | null = null;
  let monthlyImportRates: number[] | null = null;
  const commercialProfile = ["business", "farm", "community"].includes(String(value.property_type));
  if (value.monthly_usage_kwh !== undefined && value.monthly_usage_kwh !== null) {
    if (!Array.isArray(value.monthly_usage_kwh) || value.monthly_usage_kwh.length !== 12
      || value.monthly_usage_kwh.some(item => typeof item !== "number" || !Number.isFinite(item) || item < 0 || item > 100000)) return null;
    monthlyUsageKwh = value.monthly_usage_kwh as number[];
    const annualProfileKwh = monthlyUsageKwh.reduce((sum, monthKwh) => sum + monthKwh, 0);
    const maximumAnnualProfileKwh = commercialProfile ? 1200000 : 100000;
    if (annualProfileKwh < 500 || annualProfileKwh > maximumAnnualProfileKwh) return null;
  }
  if (value.monthly_import_rate_aud_per_kwh !== undefined && value.monthly_import_rate_aud_per_kwh !== null) {
    const ratesAllowed = commercialProfile || (value.property_type === "home" && value.existing_solar === "no");
    if (!Array.isArray(value.monthly_import_rate_aud_per_kwh) || value.monthly_import_rate_aud_per_kwh.length !== 12
      || value.monthly_import_rate_aud_per_kwh.some(item => typeof item !== "number" || !Number.isFinite(item) || item < 0 || item > 10)
      || monthlyUsageKwh === null || !ratesAllowed) return null;
    monthlyImportRates = value.monthly_import_rate_aud_per_kwh as number[];
  }
  const bill = finiteOrNull(value.bill_total, 1, 20000);
  const days = finiteOrNull(value.bill_days, 1, 366);
  const kwh = finiteOrNull(value.kwh_period, 0, 1000000);
  const supply = finiteOrNull(value.daily_supply_charge, 0, 100);
  const flat = finiteOrNull(value.flat_rate, 0, 10);
  const peak = finiteOrNull(value.peak_rate, 0, 10);
  const offpeak = finiteOrNull(value.offpeak_rate, 0, 10);
  const controlled = finiteOrNull(value.controlled_rate, 0, 10);
  const peakSharePercent = finiteOrNull(value.peak_usage_share_percent, 0, 100);
  const controlledSharePercent = finiteOrNull(value.controlled_usage_share_percent, 0, 100);
  const demandRate = finiteOrNull(value.demand_charge_aud_per_kw, 0, 1000);
  const peakDemand = finiteOrNull(value.peak_demand_kw, 0, 5000);
  const fit = finiteOrNull(value.fit_rate, 0, 10);
  const battery = finiteOrNull(value.battery_usable_kwh, 5, 50);
  const batteryQuote = finiteOrNull(value.battery_quote_aud, 1, 100000);
  const solarReplacementCost = finiteOrNull(value.solar_replacement_cost_aud, 1, 100000);
  const solarReplacementYear = finiteOrNull(value.solar_replacement_year, 1, 10);
  const batteryReplacementCost = finiteOrNull(value.battery_replacement_cost_aud, 1, 100000);
  const batteryReplacementYear = finiteOrNull(value.battery_replacement_year, 1, 10);
  const existingPvSize = finiteOrNull(value.existing_pv_size_kw, 0.1, 100);
  const existingPvGeneration = finiteOrNull(value.existing_pv_generation_kwh, 0, 200000);
  const existingPvExport = finiteOrNull(value.existing_pv_export_kwh, 0, 200000);
  if ([bill, days, kwh, supply, flat, peak, offpeak, controlled, peakSharePercent, controlledSharePercent, demandRate, peakDemand, fit, battery, batteryQuote, solarReplacementCost, solarReplacementYear, batteryReplacementCost, batteryReplacementYear, existingPvSize, existingPvGeneration, existingPvExport].some(item => item === undefined)) return null;
  if ((solarReplacementCost === null) !== (solarReplacementYear === null) || (batteryReplacementCost === null) !== (batteryReplacementYear === null)) return null;
  if ((solarReplacementYear !== null && !Number.isInteger(solarReplacementYear)) || (batteryReplacementYear !== null && !Number.isInteger(batteryReplacementYear))) return null;
  if (bill === null || days === null) return null;
  if (typeof value.property_type !== "string" || !properties.has(value.property_type)) return null;
  if (typeof value.postcode !== "string" || !/^\d{4}$/.test(value.postcode)) return null;
  if (typeof value.tariff_type !== "string" || !tariffs.has(value.tariff_type)) return null;
  const demandPeriods = new Set(["day", "month", "quarter", "year"]);
  if (value.demand_period !== undefined && value.demand_period !== null && value.demand_period !== "" && (typeof value.demand_period !== "string" || !demandPeriods.has(value.demand_period))) return null;
  if (typeof value.usage_timing !== "string" || !usages.has(value.usage_timing)) return null;
  if (value.existing_solar !== "yes" && value.existing_solar !== "no" && value.existing_solar !== "unsure") return null;
  if (monthlyUsageKwh && !(
    (value.property_type === "home" && (value.existing_solar === "no" || value.existing_solar === "yes"))
    || (commercialProfile && (value.existing_solar === "no" || value.existing_solar === "yes"))
  )) return null;
  if (existingPvGeneration !== null && existingPvExport !== null && existingPvExport > existingPvGeneration) return null;
  if (value.battery_interest !== "yes" && value.battery_interest !== "no" && value.battery_interest !== "compare" && value.battery_interest !== "unsure") return null;
  if (value.battery_status !== undefined && value.battery_status !== null && value.battery_status !== "" && value.battery_status !== "yes" && value.battery_status !== "no" && value.battery_status !== "unsure") return null;
  if (value.battery_install_date !== undefined && value.battery_install_date !== null && value.battery_install_date !== "" && (typeof value.battery_install_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.battery_install_date))) return null;
  return {
    property_type: value.property_type as DetailedInput["property_type"],
    postcode: value.postcode,
    bill_total: bill as number,
    bill_days: days as number,
    kwh_period: kwh as number | null,
    tariff_type: value.tariff_type,
    daily_supply_charge: supply as number | null,
    flat_rate: flat as number | null,
    peak_rate: peak as number | null,
    offpeak_rate: offpeak as number | null,
    controlled_rate: controlled as number | null,
    peak_usage_share: peakSharePercent === null ? null : (peakSharePercent as number) / 100,
    controlled_usage_share: controlledSharePercent === null ? null : (controlledSharePercent as number) / 100,
    demand_charge_aud_per_kw: demandRate as number | null,
    demand_period: typeof value.demand_period === "string" && demandPeriods.has(value.demand_period) ? value.demand_period as DetailedInput["demand_period"] : null,
    peak_demand_kw: peakDemand as number | null,
    fit_rate: fit as number | null,
    usage_timing: value.usage_timing as DetailedInput["usage_timing"],
    existing_solar: value.existing_solar,
    battery_status: value.battery_status === "yes" || value.battery_status === "no" || value.battery_status === "unsure" ? value.battery_status : null,
    existing_pv_size_kw: existingPvSize as number | null,
    existing_pv_generation_kwh: existingPvGeneration as number | null,
    existing_pv_export_kwh: existingPvExport as number | null,
    battery_interest: value.battery_interest,
    battery_usable_kwh: battery as number | null,
    battery_install_date: typeof value.battery_install_date === "string" ? value.battery_install_date : null,
    battery_quote_aud: batteryQuote as number | null,
    solar_replacement_cost_aud: solarReplacementCost as number | null,
    solar_replacement_year: solarReplacementYear as number | null,
    battery_replacement_cost_aud: batteryReplacementCost as number | null,
    battery_replacement_year: batteryReplacementYear as number | null,
    interval_profile: intervalProfile,
    monthly_usage_kwh: monthlyUsageKwh,
    monthly_import_rate_aud_per_kwh: monthlyImportRates,
  };
}

export const onRequestPost: PagesFunction<Env> = async ({ request }) => {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return json({ error: "Same-origin request required." }, 403);
  const raw = await request.text();
  if (raw.length > 2_500_000) return json({ error: "Interval request is too large. Reduce the CSV to one year of 15- or 30-minute readings." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: "Check the submitted calculator values." }, 400); }
  let intervalProfile: IntervalProfile | null = null;
  if (body && typeof body === "object" && "interval_profile" in body && (body as Record<string, unknown>).interval_profile != null) {
    const values = body as Record<string, unknown>;
    if (values.existing_solar !== "yes" || values.battery_status !== "no" || values.battery_interest !== "compare"
      || typeof values.battery_usable_kwh !== "number" || values.battery_usable_kwh < 5 || values.battery_usable_kwh > 50) {
      return json({ error: "Interval data is only used for a confirmed existing-solar battery comparison with a stated capacity and no battery already installed." }, 400);
    }
    const checked = validateIntervalProfile(values.interval_profile);
    if (!checked.ok) return json({ error: checked.message }, 400);
    const enteredExports = finiteOrNull(values.existing_pv_export_kwh, 0, 200000);
    const annualizedExports = checked.profile.export_kwh * 365.25 / checked.profile.coverage_days;
    if (enteredExports === null || enteredExports === undefined || Math.abs(annualizedExports - enteredExports) > Math.max(100, enteredExports * 0.2)) {
      return json({ error: "The interval file’s annualized solar exports do not align with the annual export value entered. Check that both cover the same site and a comparable year." }, 422);
    }
    intervalProfile = checked.profile;
  }
  const input = readInput(body, intervalProfile);
  if (!input) return json({ error: "Check the property, postcode, bill, tariff and existing-solar details." }, 400);
  if (input.existing_solar === "yes" && (input.existing_pv_size_kw === null || input.existing_pv_generation_kwh === null || input.existing_pv_export_kwh === null)) {
    return json({
      status: "limited",
      model_version: "ewm-existing-pv-incremental-pvgis-2026-10-27-v6",
      message: "For an existing-solar comparison, add the current panel capacity plus annual generation from the inverter/app and annual solar exports from your electricity bill. These figures let the estimate compare an upgrade with the system you already have.",
    });
  }
  const location = POSTCODE_CENTROIDS[input.postcode];
  if (!location) return json({ error: "We could not map this postcode to an ABS postal area. Check it or request a personal assessment." }, 422);
  try {
    const resource = await fetchSolarResource(request, input.postcode, location.latitude, location.longitude);
    const benchmark = nearestBenchmark(location.latitude, location.longitude, cityBenchmarks);
    return json({ ...buildDetailedComparison(input, resource, benchmark), incentives: buildIncentiveGuidance(input), location: { postcode: input.postcode, area_km2: location.areaKm2, reference: "ABS Postal Area 2021 centroid; not a property address" } });
  } catch (error) {
    console.error("Detailed solar estimate unavailable", error instanceof Error ? error.message : "unknown error");
    return json({ error: "Location-based solar data is temporarily unavailable. Your answers have not been saved; please try again or request a personal assessment." }, 503);
  }
};
