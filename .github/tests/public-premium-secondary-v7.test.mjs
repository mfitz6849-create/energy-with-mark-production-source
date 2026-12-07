import test from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";
const read=async p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
test("premium design shared by all core public journeys without modifying calculator",async()=>{
 const pages=["about/index.html","energy-check/index.html","learn/index.html","learn/business-energy/index.html"];
 for(const p of pages)assert.ok((await read(p)).includes('href="/public-premium-v7.css?v=20261031-1"'),"Missing premium styling "+p);
 const check=await read("energy-check/index.html"),learn=await read("learn/index.html"),css=await read("public-premium-v7.css");
 assert.ok(check.includes('id="quick-calculator"')&&check.includes('class="ewm-v7-check-steps"'));
 assert.equal((check.match(/<form id="quick-calculator">/g)||[]).length,1);
 assert.ok(learn.includes('href="/learn/business-energy/"'));
 assert.ok(css.includes(".ewm-public .knowledge-grid"));
 assert.ok(css.includes(".ewm-public .ewm-v7-check-steps"));
});
