import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { readPreviewReadiness, EXPECTED_PREVIEW_MIGRATIONS } from "../../functions/preview-readiness-policy.mjs";
import { PREVIEW_DB_UUID } from "../../functions/preview-d1-isolation.mjs";

function mock({ marker = PREVIEW_DB_UUID, variable = PREVIEW_DB_UUID,
  migrations = EXPECTED_PREVIEW_MIGRATIONS, tables = true, index = true } = {}) {
  const queries = [];
  const env = {
    EWM_PREVIEW_DATABASE_ID: variable,
    DB: {
      prepare(sql) {
        queries.push(sql);
        if (sql.includes("ewm_preview_environment_identity")) {
          return { bind() { return { first: async () => ({ value: marker }) }; } };
        }
        if (sql.includes("d1_migrations")) {
          return { all: async () => ({ results: migrations.map(name => ({ name })) }) };
        }
        if (sql.includes("type='table'")) {
          return { bind() { return { all: async () => ({
            results: tables ? ["people", "opportunities", "enquiries", "activity_events",
              "owner_unavailability_blocks"].map(name => ({ name })) : [],
          }) }; } };
        }
        if (sql.includes("type='index'")) {
          return { bind() { return { all: async () => ({ results: index ? [
            "owner_unavailability_active_window_idx",
            "acquisition_prospects_sector_summary_idx",
            "acquisition_events_prospect_type_idx",
          ].map(name => ({ name })) : [] }) }; } };
        }
        throw new Error("Unexpected database query");
      },
    },
  };
  return { env, queries };
}
test("Preview remains pinned to its isolated 28 migrations while Production adds 0029", async () => {
  const names = (await readdir(new URL("../../migrations/", import.meta.url)))
    .filter(x => /^\d{4}_.+\.sql$/.test(x)).sort();
  assert.deepEqual(EXPECTED_PREVIEW_MIGRATIONS, names.slice(0, 28));
  assert.ok(names.length >= 29, "Later migrations must not move or alter Preview's pinned 28-migration contract");
  assert.equal(names[28], "0029_acquisition_inbox_reply_indexes.sql");
});
test("missing or different Preview variable refuses to query any database", async () => {
  const ctx = mock({ variable: "" });
  const result = await readPreviewReadiness(ctx.env);
  assert.equal(result.status, "preview_configuration_not_verified");
  assert.equal(result.ready, false);
  assert.equal(ctx.queries.length, 0);
});
test("incorrect database identity refuses to query migrations", async () => {
  const ctx = mock({ marker: "an-unapproved-database" });
  const result = await readPreviewReadiness(ctx.env);
  assert.equal(result.status, "preview_database_identity_not_verified");
  assert.equal(result.ready, false);
  assert.equal(ctx.queries.length, 1);
});
test("missing or altered migration history is not ready", async () => {
  for (const migrations of [
    EXPECTED_PREVIEW_MIGRATIONS.slice(0, 25),
    [...EXPECTED_PREVIEW_MIGRATIONS.slice(0,25), "0026_wrong.sql"],
  ]) {
    const result = await readPreviewReadiness(mock({ migrations }).env);
    assert.equal(result.status, "preview_migrations_not_ready");
    assert.equal(result.ready, false);
  }
});
test("missing required tables or the owner-block index is not ready", async () => {
  for (const overrides of [{ tables: false }, { index: false }]) {
    const result = await readPreviewReadiness(mock(overrides).env);
    assert.equal(result.status, "preview_schema_incomplete");
    assert.equal(result.ready, false);
  }
});
test("correct Preview identity, migration sequence and schema are structurally ready", async () => {
  const result = await readPreviewReadiness(mock().env);
  assert.equal(result.status, "ready_for_isolated_testing");
  assert.equal(result.ready, true);
  assert.equal(result.applied_migrations, 28);
});
test("readiness route bypass is GET-only, Preview-only, and does not mutate DB", async () => {
  const middleware = await readFile(new URL("../../functions/api/_middleware.js",import.meta.url),"utf8");
  const route = await readFile(new URL("../../functions/api/preview-readiness.js",import.meta.url),"utf8");
  assert.match(middleware, /request\.method === "GET" && url\.pathname === "\/api\/preview-readiness"/);
  // The strict gate uses the full read-only migration/schema checker,
  // followed by the separate Preview-only action allowlist.
  assert.match(middleware, /readPreviewReadiness\(env\)/);
  assert.match(middleware, /previewApiAccess\(request, env\)/);
  assert.match(route, /isProjectPreviewHost\(new URL\(request\.url\)\.hostname\)/);
  assert.doesNotMatch(route, /\b(?:INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM)\b/i);
  assert.match(route, /"cache-control": "no-store"/);
});
