import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const social=read("../../crm/social/social.js");
const contentReview=read("../../crm/social/video-content-review.mjs");
const releaseReview=read("../../crm/social/video-release-readiness.mjs");

test("initial social workspace load does not fan out a duplicate review refresh",()=>{
 assert.match(social,/async function reload\(\{notify=true\}=\{\}\)/);
 assert.match(social,/if\(notify\)document\.dispatchEvent\(new Event\(['"]ewm-social-updated['"]\)\)/);
 assert.match(social,/reload\(\{notify:false\}\);\s*$/);
});

test("video review lists discard stale concurrent responses",()=>{
 for(const source of [contentReview,releaseReview]){
  assert.match(source,/let loadSequence=0;/);
  assert.match(source,/const sequence=\+\+loadSequence;/);
  assert.ok((source.match(/if\(sequence!==loadSequence\)return;/g)||[]).length>=2);
 }
});
