import type { Env } from "../_auth";
import { POSTCODE_CENTROIDS } from "../postcode-centroids";
import { annualiseBill, buildQuickEstimate, lowBillLimitMessage, nearestBenchmark, nonHomePropertyLimitMessage, SOLAR_MODEL_VERSION, type PriceBenchmark, type PvResource, type QuickSolarInput } from "../solar-model";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const allowedProperty = new Set(["home", "apartment", "business", "farm", "community", "other"]);
const allowedSector = new Set(["residential", "apartment", "small_business", "commercial", "manufacturing", "farm_rural", "sporting", "community", "public_facility", "multi_site", "other"]);
export const cityBenchmarks: PriceBenchmark[] = [
  { city: "Sydney", latitude: -33.8688, longitude: 151.2093, six_kw_aud: 5710, ten_kw_aud: 8710 },
  { city: "Melbourne", latitude: -37.8136, longitude: 144.9631, six_kw_aud: 5790, ten_kw_aud: 8900 },
  { city: "Brisbane", latitude: -27.4698, longitude: 153.0251, six_kw_aud: 6250, ten_kw_aud: 9480 },
  { city: "Adelaide", latitude: -34.9285, longitude: 138.6007, six_kw_aud: 5360, ten_kw_aud: 8370 },
  { city: "Perth", latitude: -31.9505, longitude: 115.8605, six_kw_aud: 5070, ten_kw_aud: 8250 },
  { city: "Hobart", latitude: -42.8821, longitude: 147.3272, six_kw_aud: 7310, ten_kw_aud: 11970 },
  { city: "Canberra", latitude: -35.2809, longitude: 149.1300, six_kw_aud: 5720, ten_kw_aud: 8320 },
  { city: "Darwin", latitude: -12.4634, longitude: 130.8456, six_kw_aud: 9890, ten_kw_aud: 14930 },
];

type PvgisResponse = {
  photovoltaic_performance?: { energy?: { value?: number }; peak_power?: number };
  statistics?: {
    yearly_average_energy?: { value?: number };
    year_to_year_energy_variability?: { value?: number };
    monthly_energy_summary?: { value?: number[] };
  };
  detail?: string;
};

function isFrequency(value: unknown): value is QuickSolarInput["billing_frequency"] {
  return value === "weekly" || value === "fortnightly" || value === "monthly" || value === "quarterly";
}

function isUsageTiming(value: unknown): value is QuickSolarInput["usage_timing"] {
  return value === "daytime" || value === "mixed" || value === "evening" || value === "unsure";
}

function readInput(body: unknown): QuickSolarInput | null {
  if (!body || typeof body !== "object") return null;
  const value = body as Record<string, unknown>;
  const bill = typeof value.bill === "number" ? value.bill : Number(value.bill);
  if (typeof value.property_type !== "string" || !allowedProperty.has(value.property_type)) return null;
  if (value.property_sector !== undefined && value.property_sector !== "" && (typeof value.property_sector !== "string" || !allowedSector.has(value.property_sector))) return null;
  if (typeof value.postcode !== "string" || !/^\d{4}$/.test(value.postcode)) return null;
  if (!Number.isFinite(bill) || bill < 1 || bill > 20000) return null;
  if (!isFrequency(value.billing_frequency) || !isUsageTiming(value.usage_timing)) return null;
  if (value.existing_solar !== "yes" && value.existing_solar !== "no" && value.existing_solar !== "unsure") return null;
  const optionalNumber = (key: string) => {
    if (value[key] === undefined || value[key] === null || value[key] === "") return null;
    const parsed = typeof value[key] === "number" ? value[key] : Number(value[key]);
    return Number.isFinite(parsed) ? parsed : NaN;
  };
  const existingSize = optionalNumber("existing_pv_size_kw");
  const existingGeneration = optionalNumber("existing_pv_generation_kwh");
  const existingExport = optionalNumber("existing_pv_export_kwh");
  if ([existingSize, existingGeneration, existingExport].some(item => typeof item === "number" && !Number.isFinite(item))) return null;
  return {
    property_type: value.property_type as QuickSolarInput["property_type"],
    property_sector: typeof value.property_sector === "string" && value.property_sector ? value.property_sector as QuickSolarInput["property_sector"] : undefined,
    postcode: value.postcode,
    bill,
    billing_frequency: value.billing_frequency,
    usage_timing: value.usage_timing,
    existing_solar: value.existing_solar,
    existing_pv_size_kw: existingSize,
    existing_pv_generation_kwh: existingGeneration,
    existing_pv_export_kwh: existingExport,
  };
}

function limited(message: string, input: QuickSolarInput) {
  // A factual spending baseline from the submitted bill, NOT predicted solar savings.
  return { status: "limited" as const, message, model_version: SOLAR_MODEL_VERSION,
    annual_bill_aud: Math.round(annualiseBill(input)), financial_estimate_available: false };
}

export async function fetchSolarResource(request: Request, postcode: string, latitude: number, longitude: number): Promise<PvResource> {
  const tilt = Math.min(35, Math.max(10, Math.round(Math.abs(latitude) * 0.75)));
  const cacheKey = new Request(new URL(`/_ewm-cache/pvgis-era5/${postcode}/${tilt}`, request.url).toString());
  try {
    const cached = await caches.default.match(cacheKey);
    if (cached) return await cached.json() as PvResource;
  } catch {
    // Cache is an optimisation; the public source remains the system of record.
  }

  const query = new URLSearchParams({
    latitude: latitude.toFixed(6),
    longitude: longitude.toFixed(6),
    "peak-power": "1",
    surface_tilt: String(tilt),
    surface_orientation: "0", // 0 degrees is the north-facing reference for Australia.
    irradiance_source: "ERA5", // SARAH-3 excludes Australia.
    frequency: "Monthly",
    start_time: "2014-01-01T00:00:00",
    end_time: "2025-12-31T23:59:59",
    statistics: "true",
    groupby: "Monthly",
    analysis: "Minimal",
    horizon_profile: "PVGIS",
    shading_model: "PVGIS",
  });
  const upstream = await fetch(`https://photovoltaic-geographic-information-system.ec.europa.eu/api/v6/performance/broadband?${query}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  if (!upstream.ok) throw new Error(`PV performance service returned ${upstream.status}`);
  const payload = await upstream.json() as PvgisResponse;
  const annual = Number(payload.statistics?.yearly_average_energy?.value);
  const variability = Number(payload.statistics?.year_to_year_energy_variability?.value);
  const monthly = payload.statistics?.monthly_energy_summary?.value;
  if (!Number.isFinite(annual) || annual < 300 || annual > 2500 || !Array.isArray(monthly) || monthly.length !== 12 || monthly.some(value => !Number.isFinite(value) || value < 0)) {
    throw new Error("PV performance service returned incomplete or out-of-range data");
  }
  const resource: PvResource = {
    annual_kwh_per_kw: annual,
    year_to_year_sd_kwh_per_kw: Number.isFinite(variability) && variability >= 0 ? variability : annual * 0.08,
    monthly_kwh_per_kw: monthly,
    tilt_degrees: tilt,
    source: "European Commission Joint Research Centre PVGIS v6, ERA5, 2014–2025, postcode-area-centre location, north-facing fixed plane",
  };
  try {
    await caches.default.put(cacheKey, Response.json(resource, { headers: { "cache-control": "public, max-age=2592000" } }));
  } catch {
    // Cache failure does not make a successfully calculated estimate invalid.
  }
  return resource;
}

export const onRequestPost: PagesFunction<Env> = async ({ request }) => {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return json({ error: "Same-origin request required." }, 403);
  const raw = await request.text();
  if (raw.length > 2048) return json({ error: "Request is too large." }, 413);
  let input: QuickSolarInput | null;
  try { input = readInput(JSON.parse(raw)); } catch { input = null; }
  if (!input) return json({ error: "Check the property, four-digit postcode, bill and usage selections." }, 400);
  if (input.property_type !== "home") {
    // The universal first look does not require residential-style inverter readings
    // from farms, factories or community properties. Give property-specific next steps.
    return json(limited(nonHomePropertyLimitMessage(input)!, input));
  }
  if (input.existing_solar === "unsure") {
    return json(limited("Confirm whether solar is already installed first. This first-look model will not treat an uncertain existing system as a blank roof.", input));
  }
  if (input.existing_solar === "yes" && (input.existing_pv_size_kw == null || input.existing_pv_generation_kwh == null || input.existing_pv_export_kwh == null)) {
    return json(limited("For an upgrade comparison, enter the current panel capacity and last 12 months of generation from the inverter/app plus solar exports from your electricity bill. These figures are required to compare additional solar with the system already installed.", input));
  }
  const lowBillMessage = lowBillLimitMessage(input);
  if (lowBillMessage) return json(limited(lowBillMessage, input));
  const location = POSTCODE_CENTROIDS[input.postcode];
  if (!location) return json({ error: "We could not map this postcode to an ABS postal area. Check the postcode or request a personal assessment." }, 422);
  try {
    const resource = await fetchSolarResource(request, input.postcode, location.latitude, location.longitude);
    const benchmark = nearestBenchmark(location.latitude, location.longitude, cityBenchmarks);
    return json({
      ...buildQuickEstimate(input, resource, benchmark),
      location: { postcode: input.postcode, area_km2: location.areaKm2, reference: "ABS Postal Area 2021 centroid; not a property address" },
    });
  } catch (error) {
    console.error("Solar estimate unavailable", error instanceof Error ? error.message : "unknown error");
    return json({ error: "Location-based solar data is temporarily unavailable. Your answers have not been saved; please try again or ask for a personal assessment." }, 503);
  }
};

