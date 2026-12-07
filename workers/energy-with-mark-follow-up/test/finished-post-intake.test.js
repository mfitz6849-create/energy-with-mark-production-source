import test from "node:test";
import assert from "node:assert/strict";
import {runFinishedPostIntake,hasVerifiedFinishedMedia} from "../src/finished-post-intake.js";
import {readFileSync} from "node:fs";

test("Preview never activates finished posts or accesses customer production data",async()=>{
 let queries=0,media=0;
 const env={EWM_WORKER_PREVIEW:"isolated",
  DB:{prepare(){queries++;throw Error("Preview queried Production");}},
  EWM_MEDIA:{head(){media++;throw Error("Preview accessed media");}}};
 assert.deepEqual(await runFinishedPostIntake(env),{status:"preview_disabled",registered:0});
 assert.equal(queries,0);assert.equal(media,0);
});

test("Received finished post without its actual artwork stays out of approval queue and is retried",async()=>{
 const receipt={transfer_id:"source-pkg-001",held_payload:JSON.stringify({
  schema:"ewm-social-complete-image-post-v1",
  artwork:{source_id:"EWM_IMAGE_20261106_01",
   sha256:"39ff5c53767fb9a055de4bba17b74dd378e72469406cc591fdc0e6aeee8e0a5d",format:"png"}
 })};
 const calls=[];
 const env={
  DB:{prepare(sql){calls.push(sql);return{
   bind(){return this;},
   async all(){return {success:true,results:[receipt]};},
   async first(){throw Error("No post should be inserted or read");},
   async run(){throw Error("No post should be inserted");}
  }}},
  EWM_MEDIA:{async head(){return null;}}
 };
 const result=await runFinishedPostIntake(env);
 assert.equal(result.registered,0);
 assert.equal(result.pending_media,1);
 assert.equal(result.invalid,0);
 assert.equal(result.posts_published,0);
 assert.equal(calls.length,1);
 assert.match(calls[0],/kind='social_post_package'/);
});

test("Video owner approval policy keeps upstream rights and brand checks without repeated native-preview hold",()=>{
 const source=readFileSync(new URL("../../../functions/api/crm/social-one-click-review.ts",import.meta.url),"utf8");
 const start=source.indexOf("const releaseCleared=");
 const end=source.indexOf("const ownerOnly=",start);
 assert.ok(start>0&&end>start);
 const policy=source.slice(start,end);
 assert.match(policy,/cleared_with_independent_evidence/);
 assert.match(policy,/verified_against_current_master/);
 assert.match(policy,/source_sha256===b.source_sha256/);
 assert.match(policy,/content_check/);
 assert.match(policy,/caption_check/);
 assert.doesNotMatch(policy,/verified_native_ui_preview/);
});


test("New v2 video can match a real verified transfer without a static source catalogue row",()=>{
 const sha="a".repeat(64);
 const media={source_id:"EWM_VIDEO_NEW_001",sha256:sha,media_type:"video",format:"mp4"};
 const object={size:1000000,customMetadata:{source_id:media.source_id,sha256:sha,source_kind:"verified_studio_video",state:"held"},httpMetadata:{contentType:"video/mp4"}};
 const receipt={transfer_id:"verified-transfer-001",kind:"social_video",source_id:media.source_id,sha256:sha,state:"verified_private"};
 assert.equal(hasVerifiedFinishedMedia({media,object,receipt}),true);
 assert.equal(hasVerifiedFinishedMedia({media,object,receipt:{...receipt,state:"held"}}),false);
 assert.equal(hasVerifiedFinishedMedia({media,object,receipt:null}),false);
 assert.equal(hasVerifiedFinishedMedia({media,object:{...object,customMetadata:{...object.customMetadata,sha256:"b".repeat(64)}},receipt}),false);
 assert.equal(hasVerifiedFinishedMedia({media,object,receipt:{...receipt,source_id:"OTHER_SOURCE"}}),false);
 assert.equal(hasVerifiedFinishedMedia({media,object:{...object,customMetadata:{...object.customMetadata,state:"public"}},receipt}),false);
 assert.equal(hasVerifiedFinishedMedia({media:{...media,source_id:"../forged"},object,receipt}),false);
});
test("New v2 image requires its own exact verified original; no approval from package JSON alone",()=>{
 const sha="b".repeat(64);
 const media={source_id:"EWM_IMAGE_NEW_001",sha256:sha,media_type:"image",format:"png"};
 const object={size:2000000,customMetadata:{source_id:media.source_id,sha256:sha,source_kind:"verified_studio_artwork",state:"held"},httpMetadata:{contentType:"image/png"}};
 const receipt={transfer_id:"verified-transfer-002",kind:"social_artwork",source_id:media.source_id,sha256:sha,state:"verified_private"};
 assert.equal(hasVerifiedFinishedMedia({media,object,receipt}),true);
 assert.equal(hasVerifiedFinishedMedia({media,object,receipt:{...receipt,kind:"social_video"}}),false);
 assert.equal(hasVerifiedFinishedMedia({media,object:{...object,httpMetadata:{contentType:"image/jpeg"}},receipt}),false);
 assert.equal(hasVerifiedFinishedMedia({media,object:null,receipt}),false);
});
