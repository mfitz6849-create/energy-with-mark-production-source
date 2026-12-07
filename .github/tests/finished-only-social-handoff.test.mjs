import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateFinishedPostTransfer} from "../../functions/studio-finished-post-handoff.mjs";
import {runFinishedPostIntake} from "../../workers/energy-with-mark-follow-up/src/finished-post-intake.js";

const DIGEST="2ed80873348ecc177defe8372b839f3520ac38c3e4a2b11b5d5b4dfbcbb0f3ef";
const IMAGE_HASH="39ff5c53767fb9a055de4bba17b74dd378e72469406cc591fdc0e6aeee8e0a5d";
const SOURCE="EWM_VIDEO_085_R3";
const DEST={facebook:"1205946702606091",instagram:"mark.fitzpatrick2026",
 tiktok:"markfitzpatrickenergy",youtube:"UCEhh2kBVexuoOyZ6FM7cJgQ"};
const creative={
 concept:"Flat Roof Solar: What to Check Before You Buy",
 audience:"Australian commercial property owners",
 objective:"Help owners review solar roof layout before committing",
 cta_url:"https://energywithmark.com.au/",
 research:[{claim:"Solar system design depends on the property and use pattern.",
  url:"https://www.energy.gov.au/solar",checked_at:"2026-11-06",recheck_by:"2030-12-31"}],
 caveats:["Illustration is a fictional example and not a customer installation."]};
const qa=sha=>({status:"all_passed",media_sha256:sha,checked_at:"2026-11-06",
 evidence_ref:"/Energy With Mark/Social Media Studio/release-proof.json",
 checks:{claims:true,rights:true,brand:true,media_playback:true,captions:true,
  accessibility:true,platform_format:true,safe_zones:true,audio:true}});
function completeVideo(){
 return {schema:"ewm-social-finished-post-v2",
  media:{source_id:SOURCE,sha256:DIGEST,media_type:"video",format:"mp4",
   rights_basis:"original_generated",
   rights_evidence:"Original generated media, audio and current brand rights evidence in the producer release pack."},
  creative,producer_qa:qa(DIGEST),
  platform_posts:[
   {platform:"facebook",account_id:DEST.facebook,
    title:"Flat Roof Solar — Three Checks",body:"Flat roof solar needs the right tilt and clear spacing. Check the details before you buy.",
    alt_text:"Original animation of a solar array on a commercial flat roof.",hashtags:["#EnergyWithMark"],
    publish_at:"2030-11-20T09:30:00+11:00"},
   {platform:"youtube",account_id:DEST.youtube,youtube_made_for_kids:false,
    title:"Flat Roof Solar — Three Checks",body:"Check the roof, spacing and layout before buying a commercial solar system.",
    alt_text:"Illustrative Australian commercial solar roof video.",hashtags:["#EnergyWithMark"],
    publish_at:"2030-11-21T09:30:00+11:00"}]};
}
const sourceVideo={source_id:SOURCE,sha256:DIGEST,media_type:"video",format:"mp4",hosted:true,ambiguous_hash:false};
const NOW=new Date("2026-11-07T01:00:00Z");


test("A real Melbourne Saturday QA date is accepted during Friday UTC, but future/stale evidence fails",()=>{
 const item=completeVideo();
 item.producer_qa.checked_at="2026-11-07";
 const localNow=new Date("2026-11-06T17:00:00Z"); // Saturday 04:00 Melbourne
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,localNow).ok,true);
 item.producer_qa.checked_at="2026-11-08";
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,localNow).status,"producer_handoff_not_complete");
 item.producer_qa.checked_at="2026-10-01";
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,localNow).status,"producer_handoff_not_complete");
});
privateStudioTest(test,"The actual bakery file is registered exactly once with its archive member and SHA",async()=>{
 const {RECENT_HELD_STUDIO_CANDIDATES}=privateStudioCatalogues["studio-recent-library-candidates"].values;
 const found=RECENT_HELD_STUDIO_CANDIDATES.filter(x=>
  x.source_id==="EWM_IMAGE_BAKERY_THREE_CHECKS_20261107_V1");
 assert.equal(found.length,1);
 assert.equal(found[0].kind,"static_artwork");
 assert.equal(found[0].source_sha256,"262bf0426c66424c0b87e971234fa2c588725e340fa5708b5fcaad641ff7c2ae");
 assert.equal(found[0].asset_member,"EWM_Bakery_Energy_Three_Checks_V1_2026-11-07.png");
});

test("A complete video and producer QA are sufficient for handoff without repeating content testing",()=>{
 const v=validateFinishedPostTransfer(completeVideo(),sourceVideo,NOW);
 assert.equal(v.ok,true,JSON.stringify(v));
 assert.equal(v.variants.length,2);
 assert.equal(v.production_checks_repeated,false);
 assert.equal(v.variants[0].asset_url,"https://energywithmark.com.au/api/social-video-media/"+DIGEST+".mp4");
 assert.equal(v.variants[1].youtube_made_for_kids,false);
});
test("Unfinished posts, mismatched files and wrong target accounts cannot appear in owner queue",()=>{
 const item=completeVideo();
 item.producer_qa.status="in_production";
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,NOW).status,"producer_handoff_not_complete");
 item.producer_qa.status="all_passed";
 item.producer_qa.checks.rights=false;
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,NOW).status,"producer_handoff_not_complete");
 item.producer_qa.checks.rights=true;
 item.media.sha256="b".repeat(64);
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,NOW).status,"exact_original_not_received");
 item.media.sha256=DIGEST;
 item.platform_posts[0].account_id="attacker";
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,NOW).status,"wrong_or_duplicate_destination");
 item.platform_posts[0].account_id=DEST.facebook;
 item.platform_posts[0].publish_at="2026-11-01T10:00:00+11:00";
 assert.equal(validateFinishedPostTransfer(item,sourceVideo,NOW).status,"unfinished_caption_or_schedule");
});
test("A finished image needs no meaningless audio QA and cannot target YouTube",()=>{
 const item=completeVideo();
 item.media={...item.media,source_id:"EWM_IMAGE_20261106_01",sha256:IMAGE_HASH,
  media_type:"image",format:"png"};
 item.producer_qa=qa(IMAGE_HASH);
 delete item.producer_qa.checks.audio;
 item.platform_posts=[{...item.platform_posts[0]}];
 const source={source_id:item.media.source_id,sha256:IMAGE_HASH,
  media_type:"image",format:"png",hosted:true,ambiguous_hash:false};
 const ok=validateFinishedPostTransfer(item,source,NOW);
 assert.equal(ok.ok,true,JSON.stringify(ok));
 assert.match(ok.variants[0].asset_url,/social-post-media/);
 item.platform_posts[0].platform="youtube";
 item.platform_posts[0].account_id=DEST.youtube;
 assert.equal(validateFinishedPostTransfer(item,source,NOW).status,"wrong_or_duplicate_destination");
});
function fakeEnv(input,receipt=true,existing=false){
 let batchCount=0,reasonUpdates=0,statements=[];
 const db={prepare(sql){
  return {bind(...args){
   return {
    all:async()=>({success:true,results:sql.includes("held_payload")?
     [{transfer_id:"source-transfer",held_payload:JSON.stringify(input)}]:[]}),
    first:async()=>{
     if(sql.includes("FROM ewm_internal_transfer_receipts"))return receipt?{transfer_id:"media-receipt",kind:args[0],source_id:args[1],sha256:args[2],state:"verified_private"}:null;
     if(sql.includes("FROM social_batches"))return existing?{id:"already"}:null;
     return null;
    },
    run:async()=>{if(sql.startsWith("UPDATE ewm_internal_transfer_receipts"))reasonUpdates++;return {meta:{changes:1}};}
   };
  }};},
  batch:async writes=>{batchCount++;statements=writes;}
 };
 const env={DB:db,EWM_MEDIA:{head:async()=>({
  size:1200000,customMetadata:{source_id:input.media.source_id,sha256:input.media.sha256,source_kind:"verified_studio_video",state:"held"},
  httpMetadata:{contentType:"video/mp4"}
 })}};
 return {env,results:()=>({batchCount,reasonUpdates,statementCount:statements.length})};
}
test("The Worker makes exactly one pending-owner batch from a verified complete package",async()=>{
 const mock=fakeEnv(completeVideo());
 const out=await runFinishedPostIntake(mock.env,NOW);
 assert.equal(out.registered,1,JSON.stringify(out));
 assert.equal(mock.results().batchCount,1);
 assert.equal(mock.results().reasonUpdates,1);
 assert.equal(mock.results().statementCount,6); // creative, two variants, batch, two items
});
test("A genuinely new V2 source works without editing the static Studio catalogue",async()=>{
 const post=completeVideo();
 post.media.source_id="EWM_VIDEO_FRESH_20261110_V1";
 const mock=fakeEnv(post);
 const result=await runFinishedPostIntake(mock.env,NOW);
 assert.equal(result.registered,1,JSON.stringify(result));
 assert.equal(result.posts_published,0);
 assert.equal(mock.results().batchCount,1);
});

test("Missing media receipt or incomplete producer QA never creates a pending batch",async()=>{
 const missing=fakeEnv(completeVideo(),false);
 assert.equal((await runFinishedPostIntake(missing.env,NOW)).pending_media,1);
 assert.equal(missing.results().batchCount,0);
 const incomplete=completeVideo();incomplete.producer_qa.checks.brand=false;
 const held=fakeEnv(incomplete,true);
 assert.equal((await runFinishedPostIntake(held.env,NOW)).invalid,1);
 assert.equal(held.results().batchCount,0);
});
test("Duplicate complete post is not re-imported or republished",async()=>{
 const mock=fakeEnv(completeVideo(),true,true);
 const result=await runFinishedPostIntake(mock.env,NOW);
 assert.equal(result.already,1);
 assert.equal(mock.results().batchCount,0);
 assert.equal(mock.results().reasonUpdates,1);
 assert.equal(result.posts_published,0);
});
test("The UI previews new video approvals privately, and public videos need exact owner authority",()=>{
 const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
 for(const path of ["crm/social/review-together.mjs","crm/social/standard-post-review.mjs"]){
  const s=read(path);
  assert.match(s,/social-video-media/);
  assert.match(s,/api\/crm\/media-preview/);
 }
 const pub=read("functions/api/social-video-media/[filename].ts");
 assert.match(pub,/batchApproved\(env,digest,sourceId\)/);
 assert.match(pub,/state='verified_private'/);
 assert.match(pub,/approved_pending_handoff/);
 assert.match(pub,/item\.studio_source_id!==sourceId/);
 const worker=read("workers/energy-with-mark-follow-up/src/index.js");
 assert.match(worker,/inboxAttemptFinished/);
 assert.match(worker,/inboxReady\(\)/);
 assert.match(worker,/Promise\.all\(\[studioIntake,inboxAttemptFinished\]\)/);
});
