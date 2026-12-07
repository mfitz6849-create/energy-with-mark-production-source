import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function databaseWithTableCount(count) {
  return {
    prepare(sql) {
      assert.match(sql, /sqlite_master/);
      return {
        bind(...names) {
          assert.deepEqual(names, ["enquiries", "people", "opportunities", "activity_events", "lark_mail_connection", "lark_mail_messages"]);
          return { first: async () => ({ count }) };
        },
      };
    },
  };
}

test("read-only DB health reports ready without exposing table or record data", async () => {
  const response = await worker.fetch(new Request("https://worker.example/health/db"), {
    DB: databaseWithTableCount(6),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "energy-with-mark-follow-up",
    status: "ready",
    database: "reachable",
    schema: "ready",
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("read-only DB health fails closed when required schema is incomplete", async () => {
  const response = await worker.fetch(new Request("https://worker.example/health/db"), {
    DB: databaseWithTableCount(5),
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    service: "energy-with-mark-follow-up",
    status: "schema_not_ready",
    database: "reachable",
  });
});

test("read-only DB health hides database errors", async () => {
  const response = await worker.fetch(new Request("https://worker.example/health/db"), { DB: {
    prepare() { throw new Error("private database details"); },
  } });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    service: "energy-with-mark-follow-up",
    status: "database_unavailable",
    database: "unavailable",
  });
});


function databaseWithTables(tables) {
  return {
    prepare(sql) {
      assert.match(sql, /sqlite_master/);
      return {
        bind(...names) {
          return { all: async () => ({ results: names.filter(name => tables.includes(name)).map(name => ({ name })) }) };
        },
      };
    },
  };
}

test("follow-up health requires the isolated Sent-folder sync schema", async () => {
  const tables = ["enquiries", "people", "opportunities", "activity_events",
    "lark_mail_connection", "lark_mail_messages", "lark_mail_folder_sync_state"];
  const response = await worker.fetch(new Request("https://worker.example/health"), { DB: databaseWithTables(tables) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "energy-with-mark-follow-up",
    status: "scheduled-worker",
    database: "reachable",
    schema: "follow_up_ready",
  });
});

test("follow-up health fails closed if the Sent-folder migration is missing", async () => {
  const tables = ["enquiries", "people", "opportunities", "activity_events",
    "lark_mail_connection", "lark_mail_messages"];
  const response = await worker.fetch(new Request("https://worker.example/health"), { DB: databaseWithTables(tables) });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    service: "energy-with-mark-follow-up",
    status: "schema_not_ready",
    database: "reachable",
    schema: "incomplete",
  });
});


test("historical /health/section2 and canonical /health/section2-schema share a safe read-only contract", async () => {
  const paths = ["/health/section2", "/health/section2-schema"];
  const results = await Promise.all(paths.map(path =>
    worker.fetch(new Request("https://worker.example" + path), { DB: null })
  ));
  assert.deepEqual(results.map(result => result.status), [503, 503]);
  const bodies = await Promise.all(results.map(result => result.json()));
  assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(bodies[0].status, "unavailable");
  assert.equal(results[0].headers.get("cache-control"), "no-store");
  assert.equal(results[0].headers.get("x-content-type-options"), "nosniff");
  const write = await worker.fetch(new Request("https://worker.example/health/section2", { method: "POST" }), { DB: null });
  assert.equal(write.status, 404);
});
