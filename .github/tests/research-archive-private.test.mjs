import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const api=readFileSync(new URL("../../functions/api/crm/research-archive.ts",import.meta.url),"utf8");
const source=readFileSync(new URL("../../crm/library/research-sources.mjs",import.meta.url),"utf8");
const page=readFileSync(new URL("../../crm/library/index.html",import.meta.url),"utf8");

test("historical source catalogue remains owner-only and private",()=>{
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/cache-control":"private, no-store"/);
 assert.match(api,/referrer-policy":"no-referrer"/);
 assert.match(api,/source_count!==manifest\.sources\.length/);
 assert.match(api,/manifest\.complete!==true/);
 assert.match(api,/owner\/knowledge-hub\/archive\/research-source-inventory-2026-11-13\.json/);
 assert.doesNotMatch(api,/onRequestPost|onRequestPut|onRequestDelete/);
});

test("original recovery ZIP remains protected and never becomes a mailing list",()=>{
 assert.match(api,/owner\/business-manager\/research-archive\/v5-v7-original-recovery-2026-10-20\.zip/);
 assert.match(api,/download!=="recovery"/);
 assert.match(api,/application\/zip/);
 assert.match(api,/source_status:"historical_reference_requires_fresh_source_verification"/);
 assert.match(api,/NOT verified current Knowledge Hub findings/);
 assert.doesNotMatch(api,/marketing_send_cleared:true|contact_ready_verified:true/);
});

test("source catalogue reads existing CRM; no customer-facing action or second CRM",()=>{
 assert.match(page,/data-ewm-knowledge-finder/);
 assert.match(page,/library-research-source-register/);
 assert.match(page,/id="library-research-category"/);
 assert.match(source,/category:currentCategory/);
 assert.match(source,/category.addEventListener\("change"/);
 assert.match(source,/\/api\/crm\/research-archive\?/);
 assert.match(source,/credentials:"same-origin"/);
 assert.doesNotMatch(source,/method:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
 assert.match(source,/Current facts and sales eligibility are unverified/);
 assert.match(source,/data\.recovery\.snapshotted_original_files/);
});
