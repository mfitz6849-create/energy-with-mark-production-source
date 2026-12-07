import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("integration and site CI compile real Pages TypeScript without deploying", async () => {
  const files = [
    "../../.github/workflows/integrated-application-checks.yml",
    "../../.github/workflows/site-incentive-checks.yml",
  ];
  for (const file of files) {
    const text = await readFile(new URL(file, import.meta.url), "utf8");
    assert.match(text, /wrangler@4\.152\.0 pages functions build functions --outfile/);
    assert.doesNotMatch(text, /node --check [^\n]*\.ts/);
    assert.doesNotMatch(text, /wrangler pages deploy|wrangler d1 migrations apply/);
  }
});

test("follow-up Worker builds Pages Functions as well as its own Worker without deploying", async () => {
  const pkg = JSON.parse(await readFile(new URL("../../workers/energy-with-mark-follow-up/package.json", import.meta.url), "utf8"));
  assert.match(pkg.scripts.verify, /wrangler pages functions build \.\.\/\.\.\/functions --outfile/);
  assert.match(pkg.scripts.verify, /wrangler deploy --dry-run/);
  assert.doesNotMatch(pkg.scripts.verify, /node --check [^\s]*\.ts/);
});
