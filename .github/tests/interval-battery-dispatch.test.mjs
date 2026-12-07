import test from "node:test";
import assert from "node:assert/strict";
import { validateIntervalProfile, simulateIntervalBatteryDispatch } from "../../functions/interval-battery-dispatch.ts";
import { readFile } from "node:fs/promises";

function sampleRows(days = 300) {
  const start = Date.parse("2025-01-01T00:00:00Z");
  return Array.from({ length: days * 48 }, (_, index) => {
    const slot = index % 48;
    return [start + index * 1_800_000, slot >= 24 && slot < 32 ? 0 : 0.2, slot >= 24 && slot < 32 ? 0.85 : 0];
  });
}

test("interval profiles accept continuous, timezone-normalized 30-minute data with at least 300 days", () => {
  const checked = validateIntervalProfile(sampleRows());
  assert.equal(checked.ok, true);
  if (!checked.ok) return;
  assert.equal(checked.profile.interval_minutes, 30);
  assert.equal(checked.profile.coverage_days, 300);
  assert.ok(checked.profile.import_kwh > 0);
  assert.ok(checked.profile.export_kwh > 0);
});

test("interval profiles reject short, gapped, malformed and out-of-bounds readings", () => {
  assert.equal(validateIntervalProfile(sampleRows(299)).ok, false);
  const gap = sampleRows();
  gap[200] = [gap[200][0] + 1_800_000, gap[200][1], gap[200][2]];
  assert.equal(validateIntervalProfile(gap).ok, false);
  const negative = sampleRows();
  negative[0] = [negative[0][0], -0.1, 0];
  assert.equal(validateIntervalProfile(negative).ok, false);
  const huge = sampleRows();
  huge[0] = [huge[0][0], 1001, 0];
  assert.equal(validateIntervalProfile(huge).ok, false);
});

test("dispatch is interval- and throughput-limited and skips uneconomic export shifting", () => {
  const checked = validateIntervalProfile(sampleRows());
  assert.equal(checked.ok, true);
  if (!checked.ok) return;
  const dispatch = simulateIntervalBatteryDispatch(checked.profile, 10, [0.15, 0.30, 0.40], [0.20, 0.05, 0.01]);
  assert.equal(dispatch.power_limit_kw, 5);
  assert.equal(dispatch.cases[0].charge_kwh, 0);
  assert.equal(dispatch.cases[0].annual_saving_aud, 0);
  for (const item of dispatch.cases.slice(1)) {
    assert.ok(item.charge_kwh <= 2500 + 1e-6);
    assert.ok(item.delivered_kwh <= item.charge_kwh);
    assert.ok(item.annual_saving_aud > 0);
  }
  assert.ok(dispatch.annualized_export_kwh > 0);
});

const calculatorSource = await readFile(new URL("../../calculator.js", import.meta.url), "utf8");
const calculatorHtml = await readFile(new URL("../../calculator/index.html", import.meta.url), "utf8");

test("interval CSV is parsed locally and raw profile is excluded from CRM and session snapshots", () => {
  assert.match(calculatorSource, /function parseIntervalCsv\(file\)/);
  assert.match(calculatorSource, /const estimatePayload = \{[\s\S]*\.\.\.data[\s\S]*interval_profile: intervalProfile[\s\S]*monthly_usage_kwh: monthlyUsageProfile[\s\S]*monthly_import_rate_aud_per_kwh: monthlyImportRateProfile[\s\S]*\}/);
  assert.match(calculatorSource, /lastSnapshot = data/);
  assert.match(calculatorSource, /JSON\.stringify\(\{ input: data, estimate: body \}\)/);
  assert.match(calculatorHtml, /only its normalized interval readings are sent temporarily/);
  assert.match(calculatorHtml, /not stored in the CRM/);
});
