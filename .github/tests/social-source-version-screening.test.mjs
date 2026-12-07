import {privateStudioCatalogues,privateStudioTest,originalStudioSource} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {screenRecentStudioCandidates} from "../../functions/studio-candidate-version-policy.mjs";
const {RECENT_HELD_STUDIO_CANDIDATES}=privateStudioCatalogues?.["studio-recent-library-candidates"]?.values||{};
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
privateStudioTest(test,"newer artwork revisions replace older sources only in new owner review intake",()=>{
 const rows=screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES);
 // November catalogue expansion: preserve all source records, including history.
 assert.equal(rows.length,RECENT_HELD_STUDIO_CANDIDATES.length);
 assert.deepEqual(rows.map(x=>[x.source_id,x.source_sha256]),RECENT_HELD_STUDIO_CANDIDATES.map(x=>[x.source_id,x.source_sha256]));
 const eligible=rows.filter(x=>x.eligible_for_owner_intake);
 const old=rows.filter(x=>x.review_registration_state==="superseded_source_candidate");
 const v86=old.filter(x=>/_V86$/.test(x.source_id));
 assert.equal(v86.length,3);
 for(const row of v86)assert.equal(row.superseded_by,row.source_id.replace(/_V86$/,"_V87"));
 for(const row of old){
  assert.equal(row.eligible_for_owner_intake,false);
  assert.ok(eligible.some(x=>x.source_id===row.superseded_by),row.source_id);
 }
 assert.equal(rows.filter(x=>x.review_registration_state==="version_conflict").length,0);
 for(const [id,winner] of [["EWM_VIDEO_089_R2","EWM_VIDEO_089_R6"],["EWM_VIDEO_090_R2","EWM_VIDEO_090_R5"],["EWM_VIDEO_091_R2","EWM_VIDEO_091_R5"],["EWM_VIDEO_092","EWM_VIDEO_092_R2"],["EWM_VIDEO_085_R2","EWM_VIDEO_085_R3"]]){
  assert.equal(old.find(x=>x.source_id===id)?.superseded_by,winner);
 }
});
test("source policy preserves older source records and blocks conflicting revision claims",()=>{
 const inputs=[{kind:"static_artwork",source_id:"A_FEED_V8",library_path:"/a",source_sha256:"a"},
  {kind:"static_artwork",source_id:"A_FEED_V9",library_path:"/b",source_sha256:"b"}];
 const results=screenRecentStudioCandidates(inputs);
 assert.equal(results[0].eligible_for_owner_intake,false);
 assert.equal(results[0].superseded_by,"A_FEED_V9");
 assert.equal(results[1].eligible_for_owner_intake,true);
 assert.equal(inputs[0].superseded_by,undefined);
 const conflicts=screenRecentStudioCandidates([{kind:"static_artwork",source_id:"A_FEED_V9",library_path:"/b",source_sha256:"b"},
 {kind:"static_artwork",source_id:"A_FEED_V9",library_path:"/tampered",source_sha256:"c"}]);
 assert.equal(conflicts.every(x=>x.review_registration_state==="version_conflict"&&!x.eligible_for_owner_intake),true);
 assert.throws(()=>screenRecentStudioCandidates(Array(201).fill(inputs[0])));
});
test("API and owner screen both enforce most-recent source eligibility",()=>{
 const api=read("../../functions/api/crm/studio-library.ts");
 const ui=read("../../crm/social/production-inbox.mjs");
 assert.match(api,/screenRecentStudioCandidates\(RECENT_HELD_STUDIO_CANDIDATES\)/);
 assert.match(api,/eligible_for_owner_intake:candidate\.eligible_for_owner_intake/);
 assert.match(ui,/eligible_for_owner_intake===true/);
 assert.match(ui,/superseded_by/);
 assert.match(ui,/window\.confirm/);
 assert.doesNotMatch(ui,/createScheduledPost|publishTo|uploadVideo/);
});


test("identical repeated source references do not invent a conflict",()=>{
 const a={kind:"static_artwork",source_id:"A_FEED_V9",library_path:"/b",source_sha256:"b"};
 const rows=screenRecentStudioCandidates([a,{...a}]);
 assert.ok(rows.every(x=>x.eligible_for_owner_intake&&x.review_registration_state==="current_source_candidate"));
});
test("conflicting same-revision identity holds the group regardless of input order",()=>{
 const a={kind:"static_artwork",source_id:"A_FEED_V8",library_path:"/a",source_sha256:"a"};
 const b={...a,library_path:"/tampered",source_sha256:"c"};
 const c={...a,source_id:"A_FEED_V9",library_path:"/b",source_sha256:"b"};
 for(const input of [[a,b,c],[c,a,b],[a,c,b]]){
  assert.ok(screenRecentStudioCandidates(input).every(x=>!x.eligible_for_owner_intake&&x.review_registration_state==="version_conflict"));
 }
});
test("video revision ten supersedes revision nine without losing historical identity",()=>{
 const a={kind:"video",source_id:"EWM_VIDEO_999_R9",library_path:"/a",source_sha256:"a"};
 const b={...a,source_id:"EWM_VIDEO_999_R10",library_path:"/b",source_sha256:"b"};
 const rows=screenRecentStudioCandidates([a,b]);
 assert.equal(rows[0].superseded_by,b.source_id);
 assert.equal(rows[0].eligible_for_owner_intake,false);
 assert.equal(rows[1].eligible_for_owner_intake,true);
});
