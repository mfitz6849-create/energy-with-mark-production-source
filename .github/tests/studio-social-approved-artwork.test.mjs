import test from "node:test";
import assert from "node:assert/strict";
import {createHash,webcrypto} from "node:crypto";
import {readFileSync} from "node:fs";
import {studioArtworkReference,verifySocialPostMedia} from "../../functions/studio-social-media-bridge.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const workspace=read("../../functions/api/crm/social-workspace.ts");
const publicRoute=read("../../functions/api/social-post-media/[filename].ts");
const ownerUi=read("../../crm/social/standard-post-review.mjs");
const staging=read("../../functions/api/crm/artwork-staging.ts");
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,2,0,0]);
const sha=createHash("sha256").update(png).digest("hex");
const url="https://energywithmark.com.au/api/social-post-media/"+sha+".png";
const object={
 size:png.length,customMetadata:{sha256:sha,source_kind:"verified_studio_artwork",state:"held",source_id:"EWM_TEST_ARTWORK_01"},
 httpMetadata:{contentType:"image/png"},
 arrayBuffer:async()=>png.buffer.slice(0)
};
test("exact original Studio artwork can be referenced without prematurely releasing it",()=>{
 const target=studioArtworkReference(url,sha,"image");
 assert.equal(target.hash,sha);
 assert.equal(target.key,"studio/artwork/"+sha+".png");
 assert.equal(target.ownerPreview,"/api/crm/artwork-preview/"+sha+".png");
 assert.deepEqual(studioArtworkReference(url,sha==="a".repeat(64)?"b".repeat(64):"a".repeat(64),"image"),{invalid:true});
 assert.deepEqual(studioArtworkReference(url,sha,"video"),{invalid:true});
 assert.equal(studioArtworkReference(url.replace("https://","http://"),sha,"image"),null);
 assert.equal(studioArtworkReference(url.replace("energywithmark.com.au","example.org"),sha,"image"),null);
 assert.equal(studioArtworkReference(url+"?x=1",sha,"image"),null);
});
test("owner review reuses producer transfer evidence without downloading the original again",async()=>{
 if(!globalThis.crypto?.subtle)globalThis.crypto=webcrypto;
 const mediaKey="studio/artwork/"+sha+".png",proofKey="studio/transfer-proof/"+sha+".json";
 const head={...object,etag:"exact-r2-original-etag"};
 const record={schema:"ewm-private-transfer-proof-v1",source_id:"EWM_TEST_ARTWORK_01",
  sha256:sha,size:png.length,key:mediaKey,etag:head.etag,verified_at:"2026-11-08T01:00:00Z"};
 let imageDownloads=0,proofWrites=0;
 const saved=new Map([[proofKey,record]]);
 const bucket={
  head:async key=>key===mediaKey?head:null,
  get:async key=>{
   if(key===mediaKey){imageDownloads++;return object}
   if(!saved.has(key))return null;
   const result=saved.get(key),str=JSON.stringify(result);
   return {size:str.length,json:async()=>result}
  },
  put:async(key,value)=>{assert.equal(key,proofKey);proofWrites++;saved.set(key,JSON.parse(value));return {etag:"proof"};}
 };
 const env={EWM_MEDIA:bucket};
 const first=await verifySocialPostMedia(env,url,sha,"image");
 const again=await verifySocialPostMedia(env,url,sha,"image");
 assert.equal(first.verified_sha256,sha);
 assert.equal(first.production_checks_repeated,false);
 assert.equal(first.verification,"original_verified_transfer_proof");
 assert.equal(again.verified_sha256,sha);
 assert.equal(imageDownloads,0,"An existing producer proof must not trigger an R2 image download");
 assert.equal(proofWrites,0,"An existing valid producer proof must not be rewritten");

 saved.delete(proofKey);
 await verifySocialPostMedia(env,url,sha,"image");
 assert.equal(imageDownloads,1,"Legacy original gets exactly one repair SHA verification");
 assert.equal(proofWrites,1);
 assert.equal(saved.get(proofKey).etag,head.etag);
 await verifySocialPostMedia(env,url,sha,"image");
 assert.equal(imageDownloads,1,"The following review reuses the repaired proof");

 head.etag="changed-object-etag";
 bucket.get=async key=>{
  if(key===mediaKey){
   imageDownloads++;
   const corrupt=png.slice();corrupt[corrupt.length-1]^=1;
   return {...object,arrayBuffer:async()=>corrupt.buffer}
  }
  const rec=saved.get(key);
  return rec?{size:JSON.stringify(rec).length,json:async()=>rec}:null
 };
 await assert.rejects(()=>verifySocialPostMedia(env,url,sha,"image"),/differs from its original verified transfer/);
 assert.equal(imageDownloads,2,"A changed object must not bypass its SHA verification");
 assert.equal(proofWrites,1,"A corrupt replacement must not be attested");
 await assert.rejects(
  ()=>verifySocialPostMedia({EWM_MEDIA:{head:async()=>({
   ...head,customMetadata:{...head.customMetadata,sha256:"b".repeat(64)}
  })}},url,sha,"image"),/not been verified and stored/);
 await assert.rejects(()=>verifySocialPostMedia({},url,sha,"image"),/not available/);
});
test("owner review and saved variants use private verification while keeping external assets checked",()=>{
 assert.match(workspace,/import \{verifySocialPostMedia\}/);
 assert.match(workspace,/verifySocialPostMedia\(env,value\.asset_url,value\.asset_sha256,value\.media_type\)/);
 assert.match(workspace,/verifySocialPostMedia\(env,item\.asset_url,item\.asset_sha256,item\.media_type\)/);
 assert.match(workspace,/verifyManifestForOwnerReview\(env,batch\.manifest_json, batch\.manifest_sha256\)/);
 assert.match(workspace,/action === "approve_batch"/);
 assert.match(workspace,/status='approved_pending_handoff'/);
 assert.match(ownerUi,/\/api\/crm\/artwork-preview\//);
 assert.match(ownerUi,/Approving an exact Studio artwork post may make that image accessible/);
 assert.match(ownerUi,/does not schedule or publish it|NOT scheduled or published/);
});
test("the public media URL is closed until an approved exact immutable batch exists",()=>{
 assert.match(publicRoute,/hostname\.toLowerCase\(\)!=="energywithmark\.com\.au"/);
 assert.match(publicRoute,/status IN \('approved_pending_handoff','handoff_pending','reported_unverified'\)/);
 assert.match(publicRoute,/json_each\(b\.manifest_json/);
 assert.match(publicRoute,/item\.asset_url!==canonical\|\|item\.asset_sha256!==digest/);
 assert.match(publicRoute,/await sha256\(raw\)!==row\.manifest_sha256/);
 assert.match(publicRoute,/sha256\(JSON\.stringify\(snapshot\)\)!==item_sha256/);
 assert.match(publicRoute,/action_key!==await sha256/);
 assert.match(publicRoute,/if\(!authorized\)return answer\(404\)/);
 assert.match(publicRoute,/object\.customMetadata\?\.state!=="held"/);
 assert.match(publicRoute,/await sha256\(bytes\)!==digest/);
 assert.match(publicRoute,/cache-control":"public, no-store"/);
 assert.doesNotMatch(publicRoute,/requireOwner|public, max-age=31536000/);
 assert.match(staging,/approved:false,published:false/);
});
