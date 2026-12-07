import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../../functions/api/health.ts";

const sha = "cd5eed6c947534294497ca95cbd75af711760958";
function context(commitSha, names = ["people", "opportunities", "enquiries", "activity_events"]) {
  return { env: { CF_PAGES_COMMIT_SHA: commitSha, DB: { prepare() { return { bind() { return { async all() { return { results: names.map(name => ({ name })) }; } }; } }; } } } };
}

test("health reports the valid Pages commit supplied at runtime", async () => {
  const response = await onRequestGet(context(sha));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.database, "reachable");
  assert.equal(body.schema, "crm_ready");
  assert.equal(body.owner_availability_schema, "pending");
  assert.equal(body.source_commit, sha);
  assert.equal(body.release, "pages-" + sha.slice(0, 12));
});

test("health omits release identity if Pages does not expose a valid runtime SHA", async () => {
  const response = await onRequestGet(context(undefined));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.database, "reachable");
  assert.equal(body.schema, "crm_ready");
  assert.equal(body.owner_availability_schema, "pending");
  assert.equal(Object.hasOwn(body, "source_commit"), false);
  assert.equal(Object.hasOwn(body, "release"), false);
});

test("health returns 503 when a required CRM table is absent", async () => {
  const response = await onRequestGet(context(sha, ["people", "opportunities", "enquiries"]));
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.database, "unavailable");
});
