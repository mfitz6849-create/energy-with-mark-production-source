import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readOwnerApprovedAssessmentFigures } from "../../../functions/assessment-approved-figures.mjs";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

async function fixture(overrides = {}) {
  const bytes = new TextEncoder().encode("%PDF-synthetic approved assessment");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  const manifest = {
    schema: "ewm-chatgpt-assessment-manifest/v1",
    handoff_id: "11111111-1111-4111-8111-111111111111",
    handoff_sha256: "a".repeat(64),
    report_sha256: sha256,
    scenarios: [
      { name: "Solar option A", size_kw: 6.6, annual_savings_range_aud: [900, 1300], installed_cost_range_aud: [7000, 11000], simple_payback_years_range: [5, 12], ten_year_net_benefit_range_aud: [-1000, 4000] },
      { name: "Battery", battery_usable_kwh: 10, annual_savings_range_aud: [400, 700] },
    ],
  };
  return {
    id: "22222222-2222-4222-8222-222222222222",
    handoff_id: manifest.handoff_id,
    handoff_sha256: manifest.handoff_sha256,
    sha256,
    byte_size: bytes.length,
    file_bytes: bytes,
    manifest_json: JSON.stringify(manifest),
    status: "approved",
    updated_at: "2026-10-27T00:00:00.000Z",
    ...overrides,
  };
}

test("shows bounded figures only for an owner-approved, hash-matched PDF and manifest", async () => {
  const result = await readOwnerApprovedAssessmentFigures(await fixture());
  assert.equal(result.status, "owner_approved_verified");
  assert.equal(result.scenarios.length, 2);
  assert.deepEqual(result.scenarios[0].annual_savings_range_aud, [900, 1300]);
  assert.deepEqual(result.scenarios[1].battery_usable_kwh, 10);
  assert.equal(result.approved_at, "2026-10-27T00:00:00.000Z");
});

test("does not expose figures from a draft or a tampered PDF", async () => {
  const report = await fixture();
  assert.deepEqual(await readOwnerApprovedAssessmentFigures({ ...report, status: "owner_review" }), { status: "not_owner_approved", scenarios: [] });
  const tampered = new Uint8Array(report.file_bytes);
  tampered[8] ^= 1;
  const result = await readOwnerApprovedAssessmentFigures({ ...report, file_bytes: tampered });
  assert.equal(result.status, "integrity_failed");
  assert.deepEqual(result.scenarios, []);
});

test("does not expose figures from a mismatched or malformed manifest", async () => {
  const report = await fixture();
  const mismatch = await readOwnerApprovedAssessmentFigures({ ...report, manifest_json: JSON.stringify({ ...JSON.parse(report.manifest_json), handoff_sha256: "b".repeat(64) }) });
  assert.equal(mismatch.status, "manifest_mismatch");
  assert.deepEqual(mismatch.scenarios, []);
  const malformedFigures = JSON.parse(report.manifest_json);
  malformedFigures.scenarios = [{ name: "Do not render", annual_savings_range_aud: [50, -10] }];
  const safe = await readOwnerApprovedAssessmentFigures({ ...report, manifest_json: JSON.stringify(malformedFigures) });
  assert.equal(safe.status, "owner_approved_no_usable_figures");
  assert.deepEqual(safe.scenarios, []);
});
