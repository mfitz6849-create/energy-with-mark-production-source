import assert from "node:assert/strict";
import test from "node:test";
import { localPreviewInventory, validatePreviewMigrationInventory, PREVIEW_ID, PRODUCTION_ID } from "../scripts/validate-preview-d1.mjs";

test("candidate includes 26 reviewed migrations in a unique safe order", () => {
  const actual = localPreviewInventory();
  assert.equal(actual.migrations.length, 26);
  assert.equal(actual.migrations[21], "0022_anonymous_analytics_aggregate.sql");
  assert.equal(actual.migrations[25], "0026_owner_unavailability_blocks.sql");
  assert.equal(actual.database_id, PREVIEW_ID);
});

test("Preview validation refuses Production and an altered migration inventory", () => {
  const original = localPreviewInventory();
  const cfg = { d1_databases: [{ binding:"DB", database_name:"ewm-business-crm-preview", database_id: PREVIEW_ID }] };
  assert.doesNotThrow(() => validatePreviewMigrationInventory(cfg, original.migrations));
  assert.throws(() => validatePreviewMigrationInventory({ d1_databases:[{...cfg.d1_databases[0],database_id:PRODUCTION_ID}] }, original.migrations), /Safety stop/);
  assert.throws(() => validatePreviewMigrationInventory({ d1_databases:[{...cfg.d1_databases[0],database_name:"ewm-business-crm"}] }, original.migrations), /Safety stop/);
  assert.throws(() => validatePreviewMigrationInventory(cfg, original.migrations.slice(0,-1)), /26/);
  assert.throws(() => validatePreviewMigrationInventory(cfg, [...original.migrations.slice(0,-1), "0026_wrong.sql"]), /changed/);
});
