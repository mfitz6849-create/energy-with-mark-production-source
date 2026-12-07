import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { EXPECTED_PREVIEW_MIGRATIONS } from "../../functions/preview-readiness-policy.mjs";
import { isIsolatedPreviewWorker, isWorkerPreviewHost, verifiedWorkerPreviewDatabase } from "../../workers/energy-with-mark-follow-up/src/preview-integrity.js";

const makeEnv = ({ flag = "isolated", marker = "8ba3fbec-45bf-4944-be51-ad9df301dd1d",
  applied = EXPECTED_PREVIEW_MIGRATIONS, missingTables = false, missingIndex = false } = {}) => {
  const queries = [];
  return {
    queries,
    EWM_WORKER_PREVIEW: flag,
    DB: { prepare(sql) {
      queries.push(sql);
      if (sql.includes("ewm_preview_environment_identity")) return { bind() { return { first: async ()=>({value:marker}) }; } };
      if (sql.includes("d1_migrations")) return { all: async ()=>({results:applied.map(name=>({name}))}) };
      if (sql.includes("type='table'")) return { bind() { return { all: async () => ({ results: missingTables ? [] : ["people", "opportunities", "enquiries", "activity_events", "owner_unavailability_blocks"].map(name => ({ name })) }) }; } };
      if (sql.includes("type='index'")) return { bind() { return { first: async () => missingIndex ? null : { name: "owner_unavailability_active_window_idx" } }; } };
      throw Error("Unexpected SQL");
    } },
  };
};

test("preview host recognition excludes the production Worker host", () => {
  assert.equal(isWorkerPreviewHost("integration-one-system-20261028-energy-with-mark-follow-up.energywithmark-admin.workers.dev"),true);
  assert.equal(isWorkerPreviewHost("3378ad09-energy-with-mark-follow-up.energywithmark-admin.workers.dev"),true);
  assert.equal(isWorkerPreviewHost("energy-with-mark-follow-up.energywithmark-admin.workers.dev"),false);
  assert.equal(isWorkerPreviewHost("energy-with-mark-follow-up.energywithmark-admin.workers.dev.evil.example"),false);
});

test("wrong or absent preview flag rejects before DB reads", async () => {
  for (const flag of ["", "production"]) {
    const env = makeEnv({flag});
    assert.equal(isIsolatedPreviewWorker(env),false);
    assert.equal(await verifiedWorkerPreviewDatabase(env),false);
    assert.equal(env.queries.length,0);
  }
});
test("wrong marker or migration history fails closed", async () => {
  assert.equal(await verifiedWorkerPreviewDatabase(makeEnv({marker:"wrong"})),false);
  assert.equal(await verifiedWorkerPreviewDatabase(makeEnv({applied:[]})),false);
  assert.equal(await verifiedWorkerPreviewDatabase(makeEnv({applied:["0001_initial.sql"]})),false);
});
test("verified isolated Worker Preview requires exact ordered migrations and schema", async () => {
  const env = makeEnv();
  assert.equal(isIsolatedPreviewWorker(env),true);
  assert.equal(await verifiedWorkerPreviewDatabase(env),true);
  assert.equal(env.queries.length,4);
  assert.equal(EXPECTED_PREVIEW_MIGRATIONS.length,28);
  // A wrong interior migration used to pass if first and last were valid.
  const tampered = [...EXPECTED_PREVIEW_MIGRATIONS];
  tampered[13] = "0014_unapproved.sql";
  assert.equal(await verifiedWorkerPreviewDatabase(makeEnv({ applied:tampered })),false);
  assert.equal(await verifiedWorkerPreviewDatabase(makeEnv({ applied:[...EXPECTED_PREVIEW_MIGRATIONS].reverse() })),false);
  assert.equal(await verifiedWorkerPreviewDatabase(makeEnv({ missingTables:true })),false);
  assert.equal(await verifiedWorkerPreviewDatabase(makeEnv({ missingIndex:true })),false);
});
test("Worker source gates all Preview health routes and disables Preview cron", async () => {
  const source = await readFile(new URL("../../workers/energy-with-mark-follow-up/src/index.js",import.meta.url),"utf8");
  const scheduled = source.slice(source.indexOf("  async scheduled("),source.indexOf("  async fetch("));
  const fetch = source.slice(source.indexOf("  async fetch("));
  assert.match(scheduled,/if \(isIsolatedPreviewWorker\(env\)\) return/);
  assert.match(fetch,/isWorkerPreviewHost\(url\.hostname\)/);
  assert.match(fetch,/verifiedWorkerPreviewDatabase\(env\)/);
  assert.match(fetch,/status: 503/);
});
test("Preview command ignores cloud dashboard base bindings, while production config is unchanged", async () => {
  const base = new URL("../../workers/energy-with-mark-follow-up/", import.meta.url);
  const config = JSON.parse(await readFile(new URL("wrangler.jsonc",base),"utf8"));
  const pkg = JSON.parse(await readFile(new URL("package.json",base),"utf8"));
  assert.equal(config.previews.vars.EWM_WORKER_PREVIEW,"isolated");
  assert.equal(config.d1_databases[0].database_name,"ewm-business-crm");
  assert.equal(config.previews.d1_databases[0].database_name,"ewm-business-crm-preview");
  assert.match(pkg.scripts.preview,/wrangler preview --ignore-base-config$/);
  assert.doesNotMatch(pkg.scripts.preview,/migrations apply|wrangler deploy/);
});
