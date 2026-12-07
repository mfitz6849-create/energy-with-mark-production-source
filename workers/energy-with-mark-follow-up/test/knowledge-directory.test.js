import test from "node:test";
import assert from "node:assert/strict";
import {KNOWLEDGE_SOURCES,seedSharedKnowledge} from "../src/knowledge-directory.js";
test("official evidence directory is not a list of automatically open grants",()=>{
 assert.equal(KNOWLEDGE_SOURCES.length,3);
 assert.equal(KNOWLEDGE_SOURCES.filter(x=>x.status==="open").length,0);
 assert.ok(KNOWLEDGE_SOURCES.every(x=>x.source_url.startsWith("https://")));
 assert.ok(KNOWLEDGE_SOURCES.find(x=>x.id==="vic-sports-infrastructure-2026").summary.includes("clubs could approach councils"));
});
test("knowledge feed is idempotent and never publishes or sends",async()=>{
 const queries=[];
 const db={prepare(sql){queries.push(sql);return {bind(){return this;},run:async()=>({meta:{changes:1}})};}};
 const out=await seedSharedKnowledge(db,new Date("2026-11-01T22:00:00Z"));
 assert.equal(out.catalogue,3);
 assert.equal(out.public_claims_published,0);
 assert.ok(queries.every(q=>q.startsWith("INSERT OR IGNORE INTO ewm_knowledge_findings")));
});