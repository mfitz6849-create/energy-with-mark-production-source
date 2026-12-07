import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { section2SchemaStatus } from "../../../workers/energy-with-mark-follow-up/src/section2-schema-bootstrap.js";
import { section2MigrationPlan } from "../../section2-controlled-migration.mjs";
import { auditLegacySection2Baseline } from "../../section2-legacy-baseline.mjs";
import { legacyIndexRepairEligibility } from "../../section2-legacy-index-repair.mjs";
import { auditLegacyDDLIntegrity } from "../../section2-legacy-ddl-audit.mjs";
import { section2LedgerReconciliationPlan } from "../../section2-ledger-reconciliation.mjs";

const json = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" }
});

// Explicit read-only diagnostics. No database writes, user-provided SQL,
// customer rows, token values, or migration execution are possible here.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isOwnerApplicationHost(new URL(request.url).hostname) || !await requireOwner(request, env)) {
    return json({ error: "Owner access required." }, 401);
  }
  try {
    const schema = await section2SchemaStatus(env.DB);
    // Read-only introspection of the canonical 0001–0014 baseline whenever
    // Wrangler's ledger is absent. This never adopts/mutates migration history.
    const legacy = schema.missing_prerequisites.includes("d1_migrations")
      ? await auditLegacySection2Baseline(env.DB) : null;
    const legacyDdl = legacy?.matching_objects === 33 && legacy.missing_columns.length === 0
      ? await auditLegacyDDLIntegrity(env.DB) : null;
    return json({ service: "energy-with-mark", section: 2, environment: "bound_database",
      checked_at: new Date().toISOString(), ...schema,
      migration: section2MigrationPlan(schema), legacy_baseline: legacy,
      legacy_ddl: legacyDdl,
      legacy_index_repair: legacy ? legacyIndexRepairEligibility(legacy) : null,
      baseline_reconciliation: legacy && legacyDdl
        ? section2LedgerReconciliationPlan(schema, legacy, legacyDdl) : null });
  } catch {
    return json({ error: "Schema status unavailable; no database changes were attempted." }, 503);
  }
};
