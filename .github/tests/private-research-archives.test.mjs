import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {WHY_PROPOSALS,RUN108,V5_ARCHIVE,RESEARCH_SNAPSHOT,loadProtectedArchive} from "../../functions/private-research-archives.mjs";
const specs=[WHY_PROPOSALS,RUN108,V5_ARCHIVE,RESEARCH_SNAPSHOT];
test("private archives use immutable owner paths, and no original source file is bundled",()=>{
 for(const spec of specs){assert.ok(spec.key.startsWith("owner/repository-privacy/"));assert.ok(spec.key.endsWith(spec.sha256+".json"));assert.match(spec.sha256,/^[a-f0-9]{64}$/);assert.ok(spec.bytes>0&&spec.bytes<=1024*1024);}
 for(const name of ["data/acquisition-why-proposals.json","data/national-run108-reviewed.json","v5-historical-research.json","national-research-snapshot.json","data/owner-research-initial-2026-11-02.json"])assert.equal(existsSync(new URL("../../functions/"+name,import.meta.url)),false);
});
test("private archive loader rejects wrong length, tampering, invalid schema and missing storage",async()=>{
 const b=new TextEncoder().encode(JSON.stringify({schema:"synthetic",rows:[{test:true}]}));const spec={key:"owner/test",bytes:b.length,sha256:createHash("sha256").update(b).digest("hex"),schema:"synthetic",field:"rows",count:1};
 const bucket={get:async key=>{assert.equal(key,spec.key);return {size:b.length,arrayBuffer:async()=>b.buffer}}};
 assert.deepEqual(await loadProtectedArchive(bucket,spec),{schema:"synthetic",rows:[{test:true}]});
 for(const invalid of [{...spec,bytes:1},{...spec,sha256:"0".repeat(64)},{...spec,schema:"wrong"},{...spec,count:2}])assert.equal(await loadProtectedArchive(bucket,invalid),null);
 assert.equal(await loadProtectedArchive(null,spec),null);
 assert.equal(await loadProtectedArchive({get:async()=>null},spec),null);
 assert.equal(await loadProtectedArchive({get:async()=>{throw Error("unavailable")}},spec),null);
});
test("every private research route checks owner access before reading archive",()=>{
 for(const name of ["acquisition-why-candidates","national-research-sync","acquisition-workspace","research-pulse","v5-knowledge","research-archive"]){
  const s=readFileSync(new URL("../../functions/api/crm/"+name+".ts",import.meta.url),"utf8");
  const use=s.indexOf("await loadProtectedArchive(")>=0?s.indexOf("await loadProtectedArchive("):s.indexOf("await Promise.all([loadProtectedArchive(");
  assert.ok(use>0,name);
  assert.ok(s.indexOf("requireOwner(request,env)")>=0&&s.indexOf("requireOwner(request,env)")<use,name);
  assert.match(s,/if\(!.*(?:archive|snapshot|staged|proposals|reviewedRun108|legacy)/,name);
  assert.doesNotMatch(s,/import .*from ".*(?:national-run108-reviewed|v5-historical-research|national-research-snapshot|acquisition-why-proposals)\.json"/);
 }
});
