import test from "node:test";
import assert from "node:assert/strict";
import {runOwnerResearchSeed,reconcileOwnerResearchSeed} from "../src/owner-research-seed.js";
import {RESEARCH_SEED,OBSERVATION_SEED,loadProtectedSeed} from "../src/private-research-seeds.mjs";
const synthetic={schema:"ewm-owner-verified-research-seed-v1",rows:Array.from({length:23},(_,i)=>({
 organization_name:"Synthetic business "+i,sector:"business",source_type:"public_business_source",
 source_url:"https://example.org/business/"+i,source_checked_at:"2026-11-02T00:00:00Z",
 verified_facts:"Synthetic fixture only",contact_email:"test"+i+"@example.org",contact_name:"",
 contact_role:"Manager",website_url:"https://example.org/",state:"VIC",hypotheses:"",contact_evidence:"Synthetic fixture"
}))};
test("private source identities pin the original row counts and byte hashes",()=>{
 assert.equal(RESEARCH_SEED.rows,93);assert.equal(OBSERVATION_SEED.rows,6);
 for(const spec of [RESEARCH_SEED,OBSERVATION_SEED]){
  assert.match(spec.sha256,/^[a-f0-9]{64}$/);
  assert.ok(spec.key.startsWith("owner/repository-privacy/"));
  assert.ok(spec.key.endsWith(spec.sha256+".json"));
 }
});
test("research import only, no campaigns, email sends, or automatic consent",async()=>{
 const queries=[],bindings=[];
 const db={prepare(q){queries.push(q);return {bind(...args){bindings.push(args);return {args,run:async()=>({meta:{changes:1}})}},all:async()=>({success:true,results:[]})}},batch:async stmts=>stmts.map(()=>({meta:{changes:1}}))};
 const out=await reconcileOwnerResearchSeed({DB:db},synthetic);
 assert.equal(out.status,"research_only_import");assert.equal(out.imported,20);
 assert.ok(queries.some(x=>x.includes("'none'")&&x.includes("'needs_permission'")));
 assert.ok(!queries.some(x=>/acquisition_outreach_drafts|acquisition_campaigns|Lark|mail:/.test(x)));
 assert.equal(bindings.length,20);
});
test("missing private source never performs DB work, reconciled marker avoids repeated downloads",async()=>{
 const DB={prepare(){throw Error("unexpected write or read")}};
 assert.equal((await runOwnerResearchSeed({DB})).status,"source_unavailable");
 assert.equal((await runOwnerResearchSeed({DB,EWM_MEDIA:{head:async()=>null,get:async()=>null}})).status,"source_unavailable");
 assert.equal((await runOwnerResearchSeed({DB,EWM_MEDIA:{head:async()=>({}),get:async()=>{throw Error("unexpected download")}}})).status,"fixed_source_already_reconciled");
});
test("protected seed loader rejects missing, wrong-length, modified, wrong-schema and malformed payloads",async()=>{
 const make=async(value)=>{const bytes=new TextEncoder().encode(JSON.stringify(value));const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");return {bytes,spec:{key:"owner/private-fixture",bytes:bytes.length,sha256,schema:"fixture-v1",rows:1}}};
 const {bytes,spec}=await make({schema:"fixture-v1",rows:[{synthetic:true}]});
 const bucket=b=>({get:async()=>({size:b.length,arrayBuffer:async()=>b.buffer})});
 assert.deepEqual(await loadProtectedSeed(bucket(bytes),spec),{schema:"fixture-v1",rows:[{synthetic:true}]});
 assert.equal(await loadProtectedSeed({get:async()=>null},spec),null);
 assert.equal(await loadProtectedSeed(bucket(bytes),{...spec,bytes:spec.bytes+1}),null);
 assert.equal(await loadProtectedSeed(bucket(bytes),{...spec,sha256:"0".repeat(64)}),null);
 assert.equal(await loadProtectedSeed(bucket(bytes),{...spec,schema:"other"}),null);
 assert.equal(await loadProtectedSeed(bucket(bytes),{...spec,rows:2}),null);
 assert.equal(await loadProtectedSeed({get:async()=>{throw Error("private source unavailable")}},spec),null);
});
