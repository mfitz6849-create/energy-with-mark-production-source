import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {loadPrivateStudioPolicy} from "../../functions/private-studio-catalogues.mjs";
const {TRUSTED_LIBRARY_ARCHIVES}=privateStudioCatalogues?.["trusted-library-archives"]?.values||{};
privateStudioTest(test,"historical source archives are exact hash, identity, filename, size matched and never approved",async()=>{
 const {exactTrustedArchive}=await loadPrivateStudioPolicy(privateStudioBucket());
 assert.equal(TRUSTED_LIBRARY_ARCHIVES.length,4);
 assert.ok(TRUSTED_LIBRARY_ARCHIVES.some(x=>x.source_id==="EWM_VIC_MFG_RUN11_PACK"&&x.category==="research"));
 for(const archive of TRUSTED_LIBRARY_ARCHIVES){
  assert.match(archive.sha256,/^[a-f0-9]{64}$/);
  assert.ok(archive.bytes>100&&archive.bytes<=18*1024*1024);
  assert.deepEqual(exactTrustedArchive(archive),archive);
  assert.equal(exactTrustedArchive({...archive,sha256:"f".repeat(64)}),null);
  assert.equal(exactTrustedArchive({...archive,filename:"spoof.zip"}),null);
  assert.equal(exactTrustedArchive({...archive,source_id:"wrong"}),null);
  assert.equal(exactTrustedArchive({...archive,bytes:archive.bytes+1}),null);
 }
});
test("worker private archive route is bounded, CRC-independent and never imports research contacts",async()=>{
 const s=await readFile(new URL("../../workers/energy-with-mark-follow-up/src/internal-transfer.js",import.meta.url),"utf8");
 assert.match(s,/library_archive:\{extensions:\["zip"\],max:MAX_ARCHIVE,storage:"r2_archive"\}/);
 assert.match(s,/exactTrustedArchive\(v\)/);
 assert.match(s,/isZip\(bytes\)/);
 assert.match(s,/original_archive_verified_private_no_import/);
 assert.match(s,/archive\?"application\/zip"/);
 assert.match(s,/source_kind:archive\?"verified_private_library_archive"/);
 assert.match(s,/if\(v.kind==="national_prospect_research"\)/);
 assert.match(s,/contact_basis/);
});
