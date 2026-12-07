export type IntervalRecord = readonly [timestampMs: number, gridImportKwh: number, solarExportKwh: number];
export type IntervalProfile = {
  interval_minutes: 15 | 30;
  coverage_days: number;
  records: IntervalRecord[];
  import_kwh: number;
  export_kwh: number;
};
export type IntervalProfileValidation = { ok: true; profile: IntervalProfile } | { ok: false; message: string };

const MAX_RECORDS = 35_520;
const MAX_INTERVAL_KWH = 1_000;
const MAX_PROFILE_KWH = 2_000_000;

export function validateIntervalProfile(value: unknown): IntervalProfileValidation {
  if (!Array.isArray(value) || value.length < 14_400 || value.length > MAX_RECORDS) {
    return { ok: false, message: "Provide a continuous 15- or 30-minute interval file covering 300–370 days." };
  }
  const rows: IntervalRecord[] = [];
  let intervalMs: number | null = null;
  let importKwh = 0;
  let exportKwh = 0;
  let previousTimestamp: number | null = null;
  for (const item of value) {
    if (!Array.isArray(item) || item.length !== 3) return { ok: false, message: "Each interval row must contain timestamp, grid import kWh and solar export kWh." };
    const [timestamp, gridImport, solarExport] = item;
    if (!Number.isSafeInteger(timestamp) || typeof gridImport !== "number" || typeof solarExport !== "number"
      || !Number.isFinite(gridImport) || !Number.isFinite(solarExport)
      || gridImport < 0 || solarExport < 0 || gridImport > MAX_INTERVAL_KWH || solarExport > MAX_INTERVAL_KWH) {
      return { ok: false, message: "Interval timestamps and non-negative kWh values must be valid and within supported bounds." };
    }
    if (previousTimestamp !== null) {
      const difference = timestamp - previousTimestamp;
      if (intervalMs === null) {
        if (difference !== 900_000 && difference !== 1_800_000) return { ok: false, message: "Use a continuous 15- or 30-minute interval series with no gaps or duplicates." };
        intervalMs = difference;
      } else if (difference !== intervalMs) {
        return { ok: false, message: "Use a continuous 15- or 30-minute interval series with no gaps or duplicates." };
      }
    }
    previousTimestamp = timestamp;
    importKwh += gridImport;
    exportKwh += solarExport;
    if (importKwh > MAX_PROFILE_KWH || exportKwh > MAX_PROFILE_KWH) return { ok: false, message: "The interval file totals exceed supported energy limits." };
    rows.push([timestamp, gridImport, solarExport]);
  }
  if (intervalMs === null) return { ok: false, message: "The interval file needs at least two dated readings." };
  const intervalMinutes = (intervalMs / 60_000) as 15 | 30;
  const coverageDays = rows.length * intervalMinutes / 1_440;
  if (coverageDays < 300 || coverageDays > 370) return { ok: false, message: "Provide a continuous 15- or 30-minute interval file covering 300–370 days." };
  return { ok: true, profile: { interval_minutes: intervalMinutes, coverage_days: coverageDays, records: rows, import_kwh: importKwh, export_kwh: exportKwh } };
}

export type IntervalBatteryCase = {
  charge_kwh: number;
  delivered_kwh: number;
  avoided_import_value_aud: number;
  export_opportunity_cost_aud: number;
  annual_saving_aud: number;
  captured_export_fraction: number;
};
export type IntervalBatteryDispatch = {
  cases: [IntervalBatteryCase, IntervalBatteryCase, IntervalBatteryCase];
  coverage_days: number;
  interval_minutes: 15 | 30;
  power_limit_kw: number;
  annualized_import_kwh: number;
  annualized_export_kwh: number;
};

export function simulateIntervalBatteryDispatch(
  profile: IntervalProfile,
  usableCapacityKwh: number,
  importRateScenarios: readonly [number, number, number],
  fitRateScenarios: readonly [number, number, number],
): IntervalBatteryDispatch {
  const intervalHours = profile.interval_minutes / 60;
  const chargeEfficiency = Math.sqrt(0.90);
  const dischargeEfficiency = Math.sqrt(0.90);
  const powerLimitKw = Math.min(5, usableCapacityKwh / 2);
  const annualizer = 365.25 / profile.coverage_days;
  const annualizedExportKwh = profile.export_kwh * annualizer;
  const annualizedImportKwh = profile.import_kwh * annualizer;

  const cases = importRateScenarios.map((importRate, index) => {
    const fitRate = fitRateScenarios[index];
    if (fitRate >= importRate * chargeEfficiency * dischargeEfficiency) {
      return { charge_kwh: 0, delivered_kwh: 0, avoided_import_value_aud: 0, export_opportunity_cost_aud: 0, annual_saving_aud: 0, captured_export_fraction: 0 };
    }
    const throughputLimit = usableCapacityKwh * 250 * profile.coverage_days / 365.25;
    let storedKwh = 0;
    let measuredChargeKwh = 0;
    let measuredDeliveredKwh = 0;
    for (let pass = 0; pass < 2; pass += 1) {
      let chargeKwh = 0;
      let deliveredKwh = 0;
      let throughput = 0;
      for (const [, rawImportKwh, rawExportKwh] of profile.records) {
        const netImportKwh = Math.max(0, rawImportKwh - rawExportKwh);
        const netExportKwh = Math.max(0, rawExportKwh - rawImportKwh);
        if (netExportKwh > 0 && throughput < throughputLimit) {
          const input = Math.min(netExportKwh, powerLimitKw * intervalHours,
            Math.max(0, (usableCapacityKwh - storedKwh) / chargeEfficiency), throughputLimit - throughput);
          storedKwh += input * chargeEfficiency;
          chargeKwh += input;
          throughput += input;
        } else if (netImportKwh > 0 && storedKwh > 0) {
          const output = Math.min(netImportKwh, powerLimitKw * intervalHours, storedKwh * dischargeEfficiency);
          storedKwh -= output / dischargeEfficiency;
          deliveredKwh += output;
        }
      }
      if (pass === 1) { measuredChargeKwh = chargeKwh; measuredDeliveredKwh = deliveredKwh; }
    }
    const annualCharge = measuredChargeKwh * annualizer;
    const annualDelivered = measuredDeliveredKwh * annualizer;
    const avoidedImportValue = annualDelivered * importRate;
    const exportOpportunityCost = annualCharge * fitRate;
    return {
      charge_kwh: annualCharge,
      delivered_kwh: annualDelivered,
      avoided_import_value_aud: avoidedImportValue,
      export_opportunity_cost_aud: exportOpportunityCost,
      annual_saving_aud: Math.max(0, avoidedImportValue - exportOpportunityCost),
      captured_export_fraction: annualizedExportKwh > 0 ? Math.min(1, annualCharge / annualizedExportKwh) : 0,
    };
  }) as [IntervalBatteryCase, IntervalBatteryCase, IntervalBatteryCase];

  return { cases, coverage_days: profile.coverage_days, interval_minutes: profile.interval_minutes, power_limit_kw: powerLimitKw, annualized_import_kwh: annualizedImportKwh, annualized_export_kwh: annualizedExportKwh };
}
