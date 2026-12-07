import test from "node:test";
import assert from "node:assert/strict";
import { PREVIEW_DB_UUID, isProjectPreviewHost } from "../../functions/preview-d1-isolation.mjs";
import { EXPECTED_PREVIEW_MIGRATIONS } from "../../functions/preview-readiness-policy.mjs";
import { onRequest } from "../../functions/api/_middleware.js";

const production = "https://energywithmark.com.au/api/enquiries";
const preview = "https://integration-one-system-20261.energy-with-mark-business.pages.dev/api/enquiries";
function env({ variable = PREVIEW_DB_UUID, marker = PREVIEW_DB_UUID,
  migrations = EXPECTED_PREVIEW_MIGRATIONS, missingTable = false, missingIndex = false } = {}) {
  const queries = [];
  return {
    queries,
    EWM_PREVIEW_DATABASE_ID: variable,
    DB: { prepare(sql) {
      queries.push(sql);
      if (sql.includes("ewm_preview_environment_identity")) {
        return { bind() { return { first: async () => ({ value: marker }) }; } };
      }
      if (sql.includes("d1_migrations")) {
        return { all: async () => ({ results: migrations.map(name => ({ name })) }) };
      }
      if (sql.includes("type='table'")) {
        return { bind() { return { all: async () => ({
          results: missingTable ? [] : ["people","opportunities","enquiries","activity_events","owner_unavailability_blocks"].map(name => ({ name }))
        }) }; } };
      }
      if (sql.includes("type='index'")) {
        return { bind() { return { all: async () => ({ results: missingIndex ? [] : [
          { name: "owner_unavailability_active_window_idx" },
          { name: "acquisition_prospects_sector_summary_idx" },
          { name: "acquisition_events_prospect_type_idx" }
        ] }) }; } };
      }
      throw Error("Unexpected SQL in isolated test");
    } },
  };
}
function context(url, binding, method = "GET") {
  let calls = 0;
  return {
    request: new Request(url, { method }), env: binding,
    next: () => { calls++; return Response.json({ ok: true }); },
    calls: () => calls,
  };
}
test("only branch Preview hostnames are gated", () => {
  assert.equal(isProjectPreviewHost(new URL(preview).hostname), true);
  assert.equal(isProjectPreviewHost("energy-with-mark-business.pages.dev"), false);
  assert.equal(isProjectPreviewHost("energywithmark.com.au"), false);
  assert.equal(isProjectPreviewHost("evil.energy-with-mark-business.pages.dev.evil.example"), false);
});
test("all customer APIs fail closed on missing identity, migrations or schema", async () => {
  for (const binding of [
    env({ variable: "" }), env({ marker: "wrong" }),
    env({ migrations: EXPECTED_PREVIEW_MIGRATIONS.slice(0,25) }),
    env({ missingTable: true }), env({ missingIndex: true }),
  ]) {
    for (const method of ["GET", "POST"]) {
      const ctx = context(preview,binding,method);
      const response = await onRequest(ctx);
      assert.equal(response.status,503);
      assert.equal(ctx.calls(),0);
      assert.equal((await response.json()).error,"preview_database_isolation_not_verified");
    }
  }
});
test("verified Preview permits only an approved local GET, never unrestricted customer POST", async () => {
  const safe = context(preview.replace("/api/enquiries","/api/crm/enquiries"),env());
  assert.equal((await onRequest(safe)).status,200);
  assert.equal(safe.calls(),1);
  const denied = context(preview,env(),"POST");
  assert.equal((await onRequest(denied)).status,423);
  assert.equal(denied.calls(),0);
});
test("only GET /api/preview-readiness is exempt, even without Preview DB", async () => {
  const url = preview.replace("/api/enquiries","/api/preview-readiness");
  const ctx = context(url,env({ variable: "" }));
  assert.equal((await onRequest(ctx)).status,200);
  assert.equal(ctx.calls(),1);
  const post = context(url,env({ variable: "" }),"POST");
  assert.equal((await onRequest(post)).status,503);
  assert.equal(post.calls(),0);
});
test("Production bypasses the Preview verifier without a database query", async () => {
  const ctx = context(production,{ DB: { prepare() { throw Error("Cannot touch Production"); } } });
  assert.equal((await onRequest(ctx)).status,200);
  assert.equal(ctx.calls(),1);
});
