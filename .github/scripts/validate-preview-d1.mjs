import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PREVIEW_NAME = "ewm-business-crm-preview";
export const PREVIEW_ID = "8ba3fbec-45bf-4944-be51-ad9df301dd1d";
export const PRODUCTION_ID = "ea90fda8-560e-470b-bda5-97aabb56af51";

export function validatePreviewMigrationInventory(config, files) {
  if (!Array.isArray(config?.d1_databases) || config.d1_databases.length !== 1) {
    throw Error("Exactly one Preview D1 database binding is required.");
  }
  const db = config.d1_databases[0];
  if (db.binding !== "DB" || db.database_name !== PREVIEW_NAME || db.database_id !== PREVIEW_ID ||
      db.database_id === PRODUCTION_ID || db.database_name === "ewm-business-crm") {
    throw Error("Safety stop: approved Preview database name/ID mismatch.");
  }
  if (!Array.isArray(files) || files.length !== 26 ||
      !files.every((name, i) => typeof name === "string" && name.startsWith(String(i + 1).padStart(4, "0") + "_") &&
        /^\d{4}_[a-z0-9_]+\.sql$/.test(name))) {
    throw Error("Expected exactly 26 unique, consecutively numbered approved D1 migrations.");
  }
  if (new Set(files).size !== files.length || files[21] !== "0022_anonymous_analytics_aggregate.sql" ||
      files[25] !== "0026_owner_unavailability_blocks.sql") {
    throw Error("Approved migration set changed; stop and review before applying Preview SQL.");
  }
  return { database_name: PREVIEW_NAME, database_id: PREVIEW_ID, migrations: files };
}

export function localPreviewInventory() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const configPath = path.join(root, "workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc");
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const migrationsDir = path.resolve(path.dirname(configPath), config.d1_databases?.[0]?.migrations_dir || "");
  const files = fs.readdirSync(migrationsDir).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
  return validatePreviewMigrationInventory(config, files);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const verified = localPreviewInventory();
  console.log("Preview database verified: " + verified.database_name + " (" + verified.database_id + ")");
  console.log("Validated migration names: " + verified.migrations.join(", "));
  console.log("No database changes were performed.");
}
