import assert from "node:assert/strict";
import test from "node:test";
import { ownerAvailabilitySchemaStatus } from "../../functions/owner-availability-readiness.mjs";

function db({ schema = "ready", recorded = true } = {}) {
  return {
    prepare(sql) {
      if (sql.includes("sqlite_master")) return {
        bind() { return { all: async () => ({ results: schema === "pending" ? [] :
          schema === "schema_mismatch" ? [{name:"owner_unavailability_blocks",type:"table"}] : [
          {name:"owner_unavailability_blocks",type:"table"},
          {name:"owner_unavailability_active_window_idx",type:"index"},
        ] }) }; },
      };
      if (sql.includes("PRAGMA")) return { all: async () => ({ results: [
        "id","starts_at","ends_at","label","status","created_by","created_at","cancelled_at",
      ].map(name => ({name})) }) };
      if (sql.includes("d1_migrations")) return {
        bind(name) { return { first: async () => recorded ? ({name}) : null }; },
      };
      throw Error("Unexpected SQL");
    },
  };
}

test("reports ready only after table/index/columns and migration history match", async () => {
  assert.equal(await ownerAvailabilitySchemaStatus(db()), "ready");
  assert.equal(await ownerAvailabilitySchemaStatus(db({ recorded:false })), "untracked");
  assert.equal(await ownerAvailabilitySchemaStatus(db({ schema:"pending" })), "pending");
  assert.equal(await ownerAvailabilitySchemaStatus(db({ schema:"schema_mismatch" })), "schema_mismatch");
});

test("D1 unavailability is not confused with an applied migration", async () => {
  assert.equal(await ownerAvailabilitySchemaStatus(null), "unavailable");
  assert.equal(await ownerAvailabilitySchemaStatus({ prepare() { throw Error("private customer data"); } }), "unavailable");
});
