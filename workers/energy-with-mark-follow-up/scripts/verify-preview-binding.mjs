import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const workerConfigURL = new URL("../wrangler.jsonc", import.meta.url);
const migrationsConfigURL = new URL("../wrangler.preview-migrations.jsonc", import.meta.url);
const productionName = "ewm-business-crm";
const productionId = "ea90fda8-560e-470b-bda5-97aabb56af51";
const previewName = "ewm-business-crm-preview";
const previewId = "8ba3fbec-45bf-4944-be51-ad9df301dd1d";

export function verifyPreviewBindings(worker, migration) {
  assert.equal(worker.name, "energy-with-mark-follow-up");
  assert.equal(worker.d1_databases?.length, 1, "One production D1 binding expected");
  const production = worker.d1_databases[0];
  assert.deepEqual([production.binding, production.database_name, production.database_id],
    ["DB", productionName, productionId]);
  assert.equal(worker.previews?.d1_databases?.length, 1, "One Preview D1 binding expected");
  const preview = worker.previews.d1_databases[0];
  assert.deepEqual([preview.binding, preview.database_name, preview.database_id],
    ["DB", previewName, previewId]);
  assert.notEqual(preview.database_id, production.database_id);
  assert.equal(migration.d1_databases?.length, 1, "Only isolated Preview migration binding allowed");
  const target = migration.d1_databases[0];
  assert.deepEqual(
    [target.binding, target.database_name, target.database_id, target.migrations_dir],
    ["DB", previewName, previewId, ".preview-reviewed-migrations"],
  );
  return { valid: true, preview: previewName };
}

export function verifyLocalPreviewBindings() {
  const worker = JSON.parse(readFileSync(workerConfigURL, "utf8"));
  const migration = JSON.parse(readFileSync(migrationsConfigURL, "utf8"));
  return verifyPreviewBindings(worker, migration);
}

if (process.argv[1] && process.argv[1].endsWith("/verify-preview-binding.mjs")) {
  const result = verifyLocalPreviewBindings();
  console.log("Preview-only Worker bindings verified: " + result.preview);
  console.log("No migration or deployment executed by this validation.");
}
