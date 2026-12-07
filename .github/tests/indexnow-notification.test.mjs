import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const [script, workflow, key] = await Promise.all([
  readFile(new URL(".github/scripts/indexnow-submit.mjs", root), "utf8"),
  readFile(new URL(".github/workflows/indexnow-notify.yml", root), "utf8"),
  readFile(new URL("a69b57653c574e5d9ae6a9d55e07e98c.txt", root), "utf8"),
]);

test("IndexNow key file is a valid public verification key", () => {
  assert.match(key.trim(), /^[a-f0-9]{32}$/i);
});

test("IndexNow submission is limited to changed, canonical public sitemap pages", () => {
  assert.match(script, /git", \["diff", "--name-only"/);
  assert.match(script, /sitemap\.xml/);
  assert.match(script, /!sitemap\.has\(url\)/);
  assert.match(script, /name="robots" content="noindex/i);
  assert.match(script, /canonical !== url/);
  assert.match(script, /<h1\\b/);
  assert.match(script, /crm\\|progress\\|api\\|bill-upload/);
  assert.match(script, /https:\/\/api\.indexnow\.org\/indexnow/);
  assert.match(script, /\[200, 202\]\.includes\(response\.status\)/);
});

test("the workflow runs only after Production branch changes and uses no secret", () => {
  assert.match(workflow, /branches: \[clean-slate-pages\]/);
  assert.doesNotMatch(workflow, /pull_request:|schedule:/);
  assert.match(workflow, /github\.event\.before/);
  assert.doesNotMatch(workflow, /secrets\./);
});
