import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const workflows=new URL("../workflows/",import.meta.url);
test("Hosted public CI uses only read-only, pinned, non-deploying actions",()=>{
 const s=readFileSync(new URL("public-source-verification.yml",workflows),"utf8");
 assert.match(s,/pull_request:\s*\n\s*branches: \[clean-slate-pages\]/);
 assert.match(s,/permissions:\s*\n\s*contents: read/);
 assert.match(s,/persist-credentials: false/);
 assert.doesNotMatch(s,/secrets\.|pull_request_target|self-hosted|wrangler deploy|migrations apply|contents: write|id-token: write/);
 const uses=[...s.matchAll(/uses: ([^\s]+)@([^\s]+)/g)];
 assert.equal(uses.length,2);
 for(const x of uses){assert.match(x[1],/^actions\/(?:checkout|setup-node)$/);assert.match(x[2],/^[a-f0-9]{40}$/);}
});
test("Legacy live-operation jobs cannot run on the public successor",()=>{
 for(const name of readdirSync(workflows).filter(x=>x.endsWith(".yml")&&x!=="public-source-verification.yml")){
  const s=readFileSync(new URL(name,workflows),"utf8").split(/^jobs:\s*$/m)[1];
  assert.ok(s,name);
  const jobs=[...s.matchAll(/^  [a-zA-Z][a-zA-Z0-9_-]*:\s*\n([^\n]*)/gm)];
  assert.ok(jobs.length,name);
  for(const [,guard] of jobs)assert.match(guard,/^    if: github\.repository == 'mfitz6849-create\/energy-with-mark-rebuild'/,name);
 }
});
test("Public test runner strips private audit variables and uses separate estimator loader",()=>{
 const s=readFileSync(new URL("../scripts/run-public-source-contracts.mjs",import.meta.url),"utf8");
 assert.match(s,/EWM_PRIVATE_\|EWM_REQUIRE_PRIVATE_\|CLOUDFLARE_/);
 assert.match(s,/delete env\[key\]/);
 assert.match(s,/filter\(x=>x!==special\)/);
 assert.match(s,/--experimental-loader/);
 assert.match(s,/if\(failures\)process\.exitCode=1/);
});
