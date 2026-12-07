export const SOLAR_MODEL_VERSION = "ewm-pvgis-era5-quick-2026-10-27-v4";

export type QuickSolarInput = {
  property_type: "home" | "apartment" | "business" | "farm" | "community" | "other";
  property_sector?: "residential" | "apartment" | "small_business" | "commercial" | "manufacturing" | "farm_rural" | "sporting" | "community" | "public_facility" | "multi_site" | "other";
  postcode: string;
  bill: number;
  billing_frequency: "weekly" | "fortnightly" | "monthly" | "quarterly";
  usage_timing: "daytime" | "mixed" | "evening" | "unsure";
  existing_solar: "yes" | "no" | "unsure";
  existing_pv_size_kw?: number | null;
  existing_pv_generation_kwh?: number | null;
  existing_pv_export_kwh?: number | null;
};

export type PvResource = {
  annual_kwh_per_kw: number;
  year_to_year_sd_kwh_per_kw: number;
  monthly_kwh_per_kw: number[];
  tilt_degrees: number;
  source: string;
};

export type PriceBenchmark = { city: string; latitude: number; longitude: number; six_kw_aud: number; ten_kw_aud: number };

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Use the same postcode solar-resource series in the quick and detailed calculators. */
export function monthlySolarEnergyFlows(sizeKw: number, resource: PvResource, yieldFactor: number, annualUseKwh: number, selfUseFraction: number, monthlyUsageKwh?: number[] | null) {
  if (!Number.isFinite(sizeKw) || sizeKw <= 0 || !Number.isFinite(yieldFactor) || yieldFactor < 0
    || !Number.isFinite(annualUseKwh) || annualUseKwh < 0 || !Number.isFinite(selfUseFraction)
    || selfUseFraction < 0 || selfUseFraction > 1 || resource.monthly_kwh_per_kw.length !== 12
    || resource.monthly_kwh_per_kw.some(value => !Number.isFinite(value) || value < 0)
    || (monthlyUsageKwh !== undefined && monthlyUsageKwh !== null && (monthlyUsageKwh.length !== 12 || monthlyUsageKwh.some(value => !Number.isFinite(value) || value < 0)))) return [];
  return resource.monthly_kwh_per_kw.map((yieldPerKw, index) => {
    const generation = sizeKw * yieldPerKw * yieldFactor;
    const monthlyUse = monthlyUsageKwh?.[index] ?? annualUseKwh / 12;
    const directUse = Math.min(generation * selfUseFraction, monthlyUse);
    return {
      month: monthNames[index],
      generation_kwh: generation,
      direct_use_kwh: directUse,
      export_kwh: Math.max(0, generation - directUse),
    };
  });
}

export function monthlyGenerationRange(sizeKw: number, resource: PvResource, lowYieldFactor = 1, highYieldFactor = 1) {
  if (!Number.isFinite(sizeKw) || sizeKw <= 0 || resource.monthly_kwh_per_kw.length !== 12
    || resource.monthly_kwh_per_kw.some(value => !Number.isFinite(value) || value < 0)) return [];
  return resource.monthly_kwh_per_kw.map((yieldPerKw, index) => ({
    month: monthNames[index],
    low_kwh: Math.floor(sizeKw * yieldPerKw * lowYieldFactor),
    high_kwh: Math.ceil(sizeKw * yieldPerKw * highYieldFactor),
  }));
}

const residentialPriceAssumptions = {
  import_low_aud_per_kwh: 0.25,
  import_high_aud_per_kwh: 0.45,
  supply_low_aud_per_day: 1.2,
  supply_high_aud_per_day: 2.5,
  export_low_aud_per_kwh: 0.03,
  export_high_aud_per_kwh: 0.10,
};

const selfConsumptionRanges: Record<QuickSolarInput["usage_timing"], [number, number]> = {
  daytime: [0.35, 0.60],
  mixed: [0.25, 0.45],
  evening: [0.15, 0.32],
  unsure: [0.20, 0.45],
};

const billDays: Record<QuickSolarInput["billing_frequency"], number> = {
  weekly: 7,
  fortnightly: 14,
  monthly: 30.4375,
  quarterly: 91.3125,
};

export function annualiseBill(input: QuickSolarInput): number {
  return input.bill * 365.25 / billDays[input.billing_frequency];
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function nearestBenchmark(latitude: number, longitude: number, benchmarks: PriceBenchmark[]): PriceBenchmark {
  const radians = (value: number) => value * Math.PI / 180;
  const distance = (point: PriceBenchmark) => {
    const dLat = radians(point.latitude - latitude);
    const dLon = radians(point.longitude - longitude);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(latitude)) * Math.cos(radians(point.latitude)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  return benchmarks.reduce((closest, candidate) => distance(candidate) < distance(closest) ? candidate : closest);
}

function priceAtSize(sizeKw: number, benchmark: PriceBenchmark): number {
  if (sizeKw <= 6) {
    // A 3 kW benchmark is 70% of the 6 kW index price; smaller systems retain fixed installation costs.
    return benchmark.six_kw_aud * (0.7 + 0.3 * (sizeKw - 3) / 3);
  }
  const fraction = (sizeKw - 6) / 4;
  return benchmark.six_kw_aud + (benchmark.ten_kw_aud - benchmark.six_kw_aud) * fraction;
}

export function nonHomePropertyLimitMessage(input: QuickSolarInput): string | null {
  const sector = input.property_sector;
  if (input.property_type === "home") {
    if (!sector || sector === "residential") return null;
    return "Your site category does not match a standard home. Choose the closest property type before estimating so the household assumptions are not applied to a different site.";
  }
  const guidance: Record<string, string> = {
    apartment: "Apartments and units need the owner’s roof or body-corporate arrangement, individual or embedded-network metering, common-area loads and export limits reviewed before a solar size or saving can be estimated.",
    small_business: "Small businesses and workshops need their retailer tariff, operating hours, daytime load, roof and export limits checked. A household tariff and price benchmark would not be reliable here.",
    commercial: "Commercial premises need a bill-backed review of tariff periods, operating hours, demand charges, site configuration and export limits before savings or system size can be estimated.",
    manufacturing: "Manufacturing and processing sites need production schedules, interval demand, tariff components, power requirements and export constraints reviewed before sizing. No household estimate is applied.",
    farm_rural: "Farm and rural sites need seasonal loads, irrigation or shed use, supply arrangements, roof locations and network/export limits reviewed before an estimate can be useful.",
    sporting: "Sporting facilities and clubs need operating schedules, shared or separately metered loads, tariff details, roof areas and export limits reviewed before an estimate can be useful.",
    community: "Community organisations need their site use, operating schedule, metering, tariff and export limits reviewed before estimating solar options.",
    public_facility: "Public and local-government facilities need the responsible site contact, operating schedule, metering, tariff and network/export limits reviewed before estimating options.",
    multi_site: "Multi-site businesses need each property’s usage, tariff, demand profile, metering and export constraints assessed separately; a single household estimate would be misleading.",
    other: "This property needs a site-specific review of its tariff, operating hours, roof, metering and export constraints before a useful estimate can be made.",
  };
  return guidance[sector || ""] || "This first-look model uses standard home assumptions. This property needs site-specific tariff, operating-hour, roof and export details before a useful solar size, savings or installed-price range can be estimated. Request a personal review; no unsupported estimate is shown here.";
}

export function lowBillLimitMessage(input: QuickSolarInput): string | null {
  if (annualiseBill(input) > residentialPriceAssumptions.supply_low_aud_per_day * 365.25) return null;
  return "This bill is at or below the lowest daily supply charge assumed by this first-look model, so it does not establish enough electricity use to size a new solar system. Check the bill amount and billing period or request a personal assessment; no solar size, savings or installed price is shown.";
}

export function buildQuickEstimate(input: QuickSolarInput, resource: PvResource, benchmark: PriceBenchmark) {
  const annualBill = annualiseBill(input);
  const propertyMessage = nonHomePropertyLimitMessage(input);
  if (propertyMessage) {
    return {
      status: "limited" as const,
      model_version: SOLAR_MODEL_VERSION,
      annual_bill_aud: Math.round(annualBill),
      message: propertyMessage,
    };
  }
  if (input.existing_solar === "unsure") {
    return {
      status: "limited" as const,
      model_version: SOLAR_MODEL_VERSION,
      annual_bill_aud: Math.round(annualBill),
      message: "You are not sure whether this property already has solar. Confirm the current system first, or request a personal review, so the estimate does not treat existing equipment as a new installation.",
    };
  }
  if (input.existing_solar === "yes") {
    const capacity = input.existing_pv_size_kw ?? null;
    const generation = input.existing_pv_generation_kwh ?? null;
    const existingExport = input.existing_pv_export_kwh ?? null;
    if (capacity === null || generation === null || existingExport === null) {
      return {
        status: "limited" as const, model_version: SOLAR_MODEL_VERSION, annual_bill_aud: Math.round(annualBill),
        message: "For an existing-solar upgrade comparison, enter the current panel capacity and last 12 months of generation from the inverter/app plus solar exports from the electricity bill. No new-system estimate is substituted for your current system.",
      };
    }
    if (!Number.isFinite(capacity) || capacity <= 0 || capacity > 7 || !Number.isFinite(generation)
      || generation <= 0 || generation > capacity * 2500 || !Number.isFinite(existingExport)
      || existingExport < 0 || existingExport > generation) {
      return {
        status: "limited" as const, model_version: SOLAR_MODEL_VERSION, annual_bill_aud: Math.round(annualBill),
        message: "The current panel capacity, annual generation or solar exports look incomplete or inconsistent. Check the inverter report and electricity bill, or request a bill-backed review; no upgrade size or savings are estimated from these figures.",
      };
    }
    const existingDirectUse = generation - existingExport;
    const exportCreditLow = existingExport * residentialPriceAssumptions.export_low_aud_per_kwh;
    const exportCreditHigh = existingExport * residentialPriceAssumptions.export_high_aud_per_kwh;
    const importUseLow = Math.max(0, (annualBill + exportCreditLow - residentialPriceAssumptions.supply_high_aud_per_day * 365.25) / residentialPriceAssumptions.import_high_aud_per_kwh);
    const importUseHigh = Math.max(importUseLow, (annualBill + exportCreditHigh - residentialPriceAssumptions.supply_low_aud_per_day * 365.25) / residentialPriceAssumptions.import_low_aud_per_kwh);
    const totalUseMid = (importUseLow + importUseHigh) / 2 + existingDirectUse;
    const targetShare = ({ daytime: 0.88, mixed: 0.76, evening: 0.62, unsure: 0.72 } as const)[input.usage_timing];
    const targetKw = clamp(totalUseMid * targetShare / Math.max(500, resource.annual_kwh_per_kw), 3, 10);
    const roundHalf = (value: number) => Math.round(value * 2) / 2;
    const totalLow = Math.max(roundHalf(targetKw * 0.82), roundHalf(capacity + 3));
    const totalHigh = Math.min(10, Math.max(roundHalf(targetKw * 1.18), totalLow + 0.5));
    if (totalLow > 10 || totalHigh < totalLow || totalLow - capacity < 3) {
      return {
        status: "limited" as const, model_version: SOLAR_MODEL_VERSION, annual_bill_aud: Math.round(annualBill),
        message: "The current system is too close to this screening model’s 10 kW benchmark for a supported minimum-size addition. A bill-backed review is needed to check inverter, export, roof and network limits; no upgrade size or price is invented.",
      };
    }
    const addedLow = roundHalf(totalLow - capacity);
    const addedHigh = roundHalf(totalHigh - capacity);
    const yieldLow = Math.max(0, resource.annual_kwh_per_kw - 1.3 * resource.year_to_year_sd_kwh_per_kw) * 0.85;
    const yieldHigh = (resource.annual_kwh_per_kw + 1.3 * resource.year_to_year_sd_kwh_per_kw) * 1.15;
    const [selfLow, selfHigh] = selfConsumptionRanges[input.usage_timing];
    const conservativeSelfLow = selfLow * 0.75;
    const conservativeSelfHigh = selfHigh * 0.75;
    const flows = (size: number, yieldFactor: number, use: number, selfShare: number) => monthlySolarEnergyFlows(size, resource, yieldFactor / Math.max(1, resource.annual_kwh_per_kw), use, selfShare);
    const sum = (rows: ReturnType<typeof monthlySolarEnergyFlows>, key: "generation_kwh" | "direct_use_kwh" | "export_kwh") => rows.reduce((total, row) => total + row[key], 0);
    const lowFlow = flows(addedLow, yieldLow, importUseLow, conservativeSelfLow);
    const highFlow = flows(addedHigh, yieldHigh, importUseHigh, conservativeSelfHigh);
    const lowDirect = sum(lowFlow, "direct_use_kwh");
    const highDirect = sum(highFlow, "direct_use_kwh");
    const lowExport = sum(lowFlow, "export_kwh");
    const highExport = sum(highFlow, "export_kwh");
    const lowSaving = Math.min(Math.max(0, annualBill - residentialPriceAssumptions.supply_high_aud_per_day * 365.25), lowDirect * residentialPriceAssumptions.import_low_aud_per_kwh + lowExport * residentialPriceAssumptions.export_low_aud_per_kwh);
    const highSaving = Math.min(Math.max(0, annualBill - residentialPriceAssumptions.supply_low_aud_per_day * 365.25), highDirect * residentialPriceAssumptions.import_high_aud_per_kwh + highExport * residentialPriceAssumptions.export_high_aud_per_kwh);
    const savings = [Math.floor(Math.min(lowSaving, highSaving)), Math.ceil(Math.max(lowSaving, highSaving))];
    const sizeRange: [number, number] = [addedLow, addedHigh];
    const currentSize = capacity;
    return {
      status: "estimate" as const,
      model_version: SOLAR_MODEL_VERSION,
      existing_pv_comparison: true,
      annual_bill_aud: Math.round(annualBill),
      annual_consumption_range_kwh: [Math.floor(importUseLow + existingDirectUse), Math.ceil(importUseHigh + existingDirectUse)],
      solar_self_consumption_range_kwh: [Math.floor(existingDirectUse + sum(lowFlow, "direct_use_kwh")), Math.ceil(existingDirectUse + sum(highFlow, "direct_use_kwh"))],
      solar_generation_range_kwh: [Math.floor(sum(lowFlow, "generation_kwh")), Math.ceil(sum(highFlow, "generation_kwh"))],
      monthly_generation_ranges_kwh: {
        option_a: monthlyGenerationRange(addedLow, resource, yieldLow / Math.max(1, resource.annual_kwh_per_kw), yieldHigh / Math.max(1, resource.annual_kwh_per_kw)),
        option_b: monthlyGenerationRange(addedHigh, resource, yieldLow / Math.max(1, resource.annual_kwh_per_kw), yieldHigh / Math.max(1, resource.annual_kwh_per_kw)),
      },
      seasonal_matching_assumption: "annual_use_evenly_distributed_by_month",
      system_size_range_kw: sizeRange,
      total_system_size_range_kw: [totalLow, totalHigh],
      existing_pv_size_kw: currentSize,
      existing_pv_generation_kwh: generation,
      existing_pv_export_kwh: existingExport,
      annual_savings_range_aud: savings,
      remaining_bill_range_aud: [Math.max(0, Math.round(annualBill - savings[1])), Math.max(0, Math.round(annualBill - savings[0]))],
      installed_price_range_aud: [Math.round(priceAtSize(addedLow, benchmark) * 0.8), Math.round(priceAtSize(addedHigh, benchmark) * 1.25)],
      price_benchmark_city: benchmark.city,
      price_benchmark_date: "2026-09-01",
      yield_range_kwh_per_kw_year: [Math.round(yieldLow), Math.round(yieldHigh)],
      resource,
      battery: { status: "more_information_needed", message: "A useful battery comparison for an existing system needs interval import/export data, inverter and export-limit details, usable battery capacity and a written installed quote. No battery savings or payback is estimated." },
      assumptions: {
        existing_pv_size_kw: capacity,
        existing_pv_generation_kwh: generation,
        existing_pv_export_kwh: existingExport,
        existing_pv_self_consumption_kwh: existingDirectUse,
        estimated_grid_import_range_kwh: [Math.floor(importUseLow), Math.ceil(importUseHigh)],
        existing_export_credit_range_aud: [Math.round(exportCreditLow), Math.round(exportCreditHigh)],
        incremental_pv_only: true,
        conservative_existing_pv_self_consumption_adjustment: 0.75,
        monthly_load_profile_assumption: "annual_use_evenly_distributed_by_month",
        roof_orientation_shade_inverter_export_limits_and_interval_load_verified: false,
        installed_price_adjustment: [0.8, 1.25],
        installed_price_includes_gst_and_federal_solar_stc_discount: true,
        state_or_territory_incentives_included: false,
      },
    };
  }
  const billMessage = lowBillLimitMessage(input);
  if (billMessage) {
    return {
      status: "limited" as const,
      model_version: SOLAR_MODEL_VERSION,
      annual_bill_aud: Math.round(annualBill),
      message: billMessage,
    };
  }
  const importUseLow = Math.max(0, (annualBill - residentialPriceAssumptions.supply_high_aud_per_day * 365.25) / residentialPriceAssumptions.import_high_aud_per_kwh);
  const importUseHigh = Math.max(0, (annualBill - residentialPriceAssumptions.supply_low_aud_per_day * 365.25) / residentialPriceAssumptions.import_low_aud_per_kwh);
  const importUseMid = (importUseLow + importUseHigh) / 2;
  const yieldLow = Math.max(0, resource.annual_kwh_per_kw - 1.3 * resource.year_to_year_sd_kwh_per_kw) * 0.85;
  const yieldHigh = (resource.annual_kwh_per_kw + 1.3 * resource.year_to_year_sd_kwh_per_kw) * 1.15;
  const targetShare = ({ daytime: 1.0, mixed: 0.82, evening: 0.62, unsure: 0.8 } as const)[input.usage_timing];
  const nominalKw = clamp(importUseMid * targetShare / Math.max(1, resource.annual_kwh_per_kw), 3, 10);
  const sizeLowKw = Math.max(3, Math.round(nominalKw * 0.8 * 2) / 2);
  const sizeHighKw = Math.min(10, Math.round(nominalKw * 1.2 * 2) / 2);
  const [selfUseLow, selfUseHigh] = selfConsumptionRanges[input.usage_timing];
  const lowFlows = monthlySolarEnergyFlows(sizeLowKw, resource, yieldLow / Math.max(1, resource.annual_kwh_per_kw), importUseLow, selfUseLow);
  const highFlows = monthlySolarEnergyFlows(sizeHighKw, resource, yieldHigh / Math.max(1, resource.annual_kwh_per_kw), importUseHigh, selfUseHigh);
  const generationLow = lowFlows.reduce((total, month) => total + month.generation_kwh, 0);
  const generationHigh = highFlows.reduce((total, month) => total + month.generation_kwh, 0);
  const directLow = lowFlows.reduce((total, month) => total + month.direct_use_kwh, 0);
  const directHigh = highFlows.reduce((total, month) => total + month.direct_use_kwh, 0);
  const exportedLow = lowFlows.reduce((total, month) => total + month.export_kwh, 0);
  const exportedHigh = highFlows.reduce((total, month) => total + month.export_kwh, 0);
  const savingsCap = Math.max(0, annualBill - residentialPriceAssumptions.supply_low_aud_per_day * 365.25);
  const savingsLow = Math.min(savingsCap, directLow * residentialPriceAssumptions.import_low_aud_per_kwh + exportedLow * residentialPriceAssumptions.export_low_aud_per_kwh);
  const savingsHigh = Math.min(savingsCap, directHigh * residentialPriceAssumptions.import_high_aud_per_kwh + exportedHigh * residentialPriceAssumptions.export_high_aud_per_kwh);
  const baseCostLow = priceAtSize(sizeLowKw, benchmark);
  const baseCostHigh = priceAtSize(sizeHighKw, benchmark);
  const annualSavingsLow = Math.round(Math.min(savingsLow, savingsHigh));
  const annualSavingsHigh = Math.round(Math.max(savingsLow, savingsHigh));

  return {
    status: "estimate" as const,
    model_version: SOLAR_MODEL_VERSION,
    annual_bill_aud: Math.round(annualBill),
    annual_consumption_range_kwh: [Math.floor(importUseLow), Math.ceil(importUseHigh)],
    solar_self_consumption_range_kwh: [Math.floor(directLow), Math.ceil(directHigh)],
    solar_generation_range_kwh: [Math.floor(generationLow), Math.ceil(generationHigh)],
    monthly_generation_ranges_kwh: {
      option_a: monthlyGenerationRange(sizeLowKw, resource, yieldLow / Math.max(1, resource.annual_kwh_per_kw), yieldHigh / Math.max(1, resource.annual_kwh_per_kw)),
      option_b: monthlyGenerationRange(sizeHighKw, resource, yieldLow / Math.max(1, resource.annual_kwh_per_kw), yieldHigh / Math.max(1, resource.annual_kwh_per_kw)),
    },
    seasonal_matching_assumption: "annual_use_evenly_distributed_by_month",
    system_size_range_kw: [sizeLowKw, sizeHighKw],
    annual_savings_range_aud: [annualSavingsLow, annualSavingsHigh],
    remaining_bill_range_aud: [Math.max(0, Math.round(annualBill - annualSavingsHigh)), Math.max(0, Math.round(annualBill - annualSavingsLow))],
    installed_price_range_aud: [Math.round(baseCostLow * 0.8), Math.round(baseCostHigh * 1.25)],
    price_benchmark_city: benchmark.city,
    price_benchmark_date: "2026-09-01",
    yield_range_kwh_per_kw_year: [Math.round(yieldLow), Math.round(yieldHigh)],
    resource,
    assumptions: {
      import_tariff_aud_per_kwh: [residentialPriceAssumptions.import_low_aud_per_kwh, residentialPriceAssumptions.import_high_aud_per_kwh],
      supply_charge_aud_per_day: [residentialPriceAssumptions.supply_low_aud_per_day, residentialPriceAssumptions.supply_high_aud_per_day],
      export_tariff_aud_per_kwh: [residentialPriceAssumptions.export_low_aud_per_kwh, residentialPriceAssumptions.export_high_aud_per_kwh],
      self_consumption_fraction: selfConsumptionRanges[input.usage_timing],
      monthly_load_profile_assumption: "annual_use_evenly_distributed_by_month",
      price_adjustment_fraction: [0.8, 1.25],
      price_includes_gst_and_federal_solar_stc_discount: true,
      state_or_territory_incentives_included: false,
      roof_area_orientation_and_shading_verified: false,
    },
    battery: {
      status: "more_information_needed" as const,
      message: "A battery estimate needs your current solar size, interval usage, import/export tariffs, backup requirements and site/inverter details. This first look does not invent a battery saving.",
    },
  };
}



