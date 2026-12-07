import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const {RECENT_HELD_STUDIO_CANDIDATES,RECENT_LIBRARY_SOURCE_OBSERVED_AT}=privateStudioCatalogues?.["studio-recent-library-candidates"]?.values||{};
import {screenRecentStudioCandidates} from "../../functions/studio-candidate-version-policy.mjs";
import {validateStudioLibraryItem} from "../../functions/studio-library-intake.mjs";
privateStudioTest(test,"new Studio source catalog is bounded, exact and remains held without transferring approval",()=>{
 assert.equal(RECENT_LIBRARY_SOURCE_OBSERVED_AT,"2026-11-06");
 assert.ok(RECENT_HELD_STUDIO_CANDIDATES.length<=200);
 const ids=new Set(),hashes=new Map();
 for(const x of RECENT_HELD_STUDIO_CANDIDATES){
  assert.equal(validateStudioLibraryItem(x).ok,true,x.source_id);
  assert.ok(/^[0-9a-f]{64}$/i.test(x.source_sha256),x.source_id);
  assert.ok(!ids.has(x.source_id),"duplicate source ID "+x.source_id);
  ids.add(x.source_id);
  const key=x.kind+"|"+x.source_sha256;
  assert.ok(!hashes.has(key),"a hash has conflicting same-kind identities "+x.source_id);
  hashes.set(key,x.source_id);
 }
 const screened=screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES);
 assert.equal(screened.length,RECENT_HELD_STUDIO_CANDIDATES.length);
 assert.equal(screened.some(x=>x.source_id==="EWM_VIDEO_111"),false,"editorial duplicate must not be promoted");
 for(const id of ["EWM_VIDEO_092_R2","EWM_VIDEO_094","EWM_VIDEO_107","EWM_VIDEO_108","EWM_VIDEO_109","EWM_VIDEO_110","EWM_VIDEO_112"]){
  assert.ok(screened.some(x=>x.source_id===id&&x.eligible_for_owner_intake),id);
 }
});
