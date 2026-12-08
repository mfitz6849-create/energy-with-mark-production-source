import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workerDirectory = new URL("../../workers/energy-with-mark-follow-up/", import.meta.url);
const productionAndPreview = JSON.parse(readFileSync(new URL("wrangler.jsonc", workerDirectory), "utf8"));
const previewMigration = JSON.parse(readFileSync(new URL("wrangler.preview-migrations.jsonc", workerDirectory), "utf8"));

const productionDb = productionAndPreview.d1_databases.find(binding => binding.binding === "DB");
const previewDb = productionAndPreview.previews?.d1_databases?.find(binding => binding.binding === "DB");
const migrationDb = previewMigration.d1_databases.find(binding => binding.binding === "DB");

test("Worker Preview and Production use distinct D1 databases", () => {
  assert.equal(productionDb?.database_name, "ewm-business-crm");
  assert.equal(previewDb?.database_name, "ewm-business-crm-preview");
  assert.ok(productionDb?.database_id);
  assert.equal(previewDb?.database_id, "8ba3fbec-45bf-4944-be51-ad9df301dd1d");
  assert.notEqual(previewDb.database_id, productionDb.database_id);
});

test("Preview migration command targets only the isolated Preview D1 database", () => {
  assert.equal(migrationDb?.database_name, "ewm-business-crm-preview");
  assert.equal(migrationDb?.database_id, previewDb?.database_id);
  assert.equal(migrationDb?.migrations_dir, ".preview-reviewed-migrations");
  assert.equal(previewMigration.d1_databases.length, 1);
  assert.doesNotMatch(JSON.stringify(previewMigration), /ea90fda8-560e-470b-bda5-97aabb56af51|ewm-business-crm\"/);
});

