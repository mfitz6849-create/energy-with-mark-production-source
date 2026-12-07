import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateCompleteImagePostPackage} from "../../functions/studio-complete-image-post.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const api=read("../../functions/api/crm/social-workspace.ts");
const html=read("../../crm/social/index.html");
const ui=read("../../crm/social/complete-image-package.mjs");
const policy=read("../../functions/social-content-policy.mjs");
const sha="a".repeat(64);
const now=new Date();
const today=now.toISOString().slice(0,10);
const after=new Date(now.getTime()+4*24*60*60*1000).toISOString();
const future=new Date(now.getTime()+30*24*60*60*1000).toISOString().slice(0,10);
const source={source_id:"EWM_ARTWORK_1234",sha256:sha,format:"png",hosted:true,ambiguous_hash:false};
const base=()=>({
 schema:"ewm-social-complete-image-post-v1",
 artwork:{
  source_id:source.source_id,sha256:sha,format:"png",
  rights_basis:"original_generated",
  rights_evidence:"Original artwork generated for Energy With Mark; final ownership rights for owner review.",
  brand_review:{checked_at:today,correct_current_logo:true,notes:"Current approved EWM logo in artwork end lock-up verified for visual QA."}
 },
 creative:{
  concept:"Solar choices depend on the property",
  audience:"Australian homeowners",
  objective:"Encourage customers to check their electricity use before buying.",
  cta_url:"https://energywithmark.com.au",
  research:[{claim:"Actual energy use and household timing should be checked before selecting solar.",
   url:"https://www.energy.gov.au/households/solar-pv-and-batteries",
   checked_at:today,recheck_by:future}],
  caveats:["Actual property consumption and equipment specifications must be checked separately."]
 },
 platform_posts:[
  {platform:"facebook",title:"Solar questions before buying",
   body:"Before choosing solar, check when your home uses electricity. Ask for a free assessment of your own bills.",
   hashtags:["#SolarAdvice","#EnergyWithMark"],
   alt_text:"Illustration of Australian solar panels on a home roof",
   publish_at:after},
  {platform:"instagram",title:"Check your solar questions",
   body:"Solar is different for every home. Find out when you use power before choosing a new system. Free energy advice.",
   hashtags:["#SolarAdvice","#EnergyWithMark"],
   alt_text:"Original solar rooftop graphic with daytime usage labels",publish_at:after}
 ]});
test("one complete pack creates verified two-platform versions without inventing a publish action",()=>{
 const result=validateCompleteImagePostPackage(base(),source,now);
 assert.equal(result.ok,true);
 assert.equal(result.variants.length,2);
 assert.equal(result.canonical_url,"https://energywithmark.com.au/api/social-post-media/"+sha+".png");
 assert.equal(result.variants[0].account_id,"1205946702606091");
 assert.equal(result.variants[1].account_id,"mark.fitzpatrick2026");
 assert.equal(result.approval_required,true);
 assert.equal(result.auto_publish,false);
});
test("absent original bytes, altered SHA, rights evidence, brand QA and sources block package",()=>{
 assert.equal(validateCompleteImagePostPackage(base(),{...source,hosted:false},now).ok,false);
 assert.equal(validateCompleteImagePostPackage(base(),{...source,ambiguous_hash:true},now).ok,false);
 assert.equal(validateCompleteImagePostPackage(base(),{...source,sha256:"b".repeat(64)},now).ok,false);
 const noRights=base();noRights.artwork.rights_evidence="None";
 assert.equal(validateCompleteImagePostPackage(noRights,source,now).ok,false);
 const wrongLogo=base();wrongLogo.artwork.brand_review.correct_current_logo=false;
 assert.equal(validateCompleteImagePostPackage(wrongLogo,source,now).ok,false);
 const oldBrand=base();oldBrand.artwork.brand_review.checked_at=new Date(now.getTime()-30*86400000).toISOString().slice(0,10);
 assert.equal(validateCompleteImagePostPackage(oldBrand,source,now).ok,false);
 const stale=base();stale.creative.research[0].recheck_by=today;
 assert.equal(validateCompleteImagePostPackage(stale,source,now).ok,false);
});
test("duplicate platforms, unsourced captions, altered URL and past time are rejected",()=>{
 const duplicate=base();duplicate.platform_posts[1].platform="facebook";
 assert.equal(validateCompleteImagePostPackage(duplicate,source,now).ok,false);
 const tooShort=base();tooShort.platform_posts[0].body="Hi";
 assert.equal(validateCompleteImagePostPackage(tooShort,source,now).ok,false);
 const wrongUrl=base();wrongUrl.platform_posts[0].asset_url="https://example.org/graphic.png";
 assert.equal(validateCompleteImagePostPackage(wrongUrl,source,now).ok,false);
 const past=base();past.platform_posts[0].publish_at=new Date(now.getTime()-3600000).toISOString();
 assert.equal(validateCompleteImagePostPackage(past,source,now).ok,false);
 const invalidTags=base();invalidTags.platform_posts[0].hashtags=["Not a hashtag"];
 assert.equal(validateCompleteImagePostPackage(invalidTags,source,now).ok,false);
 const video=base();video.platform_posts[0].media_type="video";
 assert.equal(validateCompleteImagePostPackage(video,source,now).ok,false);
});
test("one server transaction creates pending exact review, NOT approval or provider schedule",()=>{
 assert.match(api,/if \(input\.action === "prepare_complete_image_post"\)/);
 assert.match(api,/validateCompleteImagePostPackage\(submission,source\)/);
 assert.match(api,/verifySocialPostMedia\(env,checked\.canonical_url,source\.sha256,"image"\)/);
 assert.match(api,/createImmutableManifest\(batchItems,batchId\)/);
 assert.match(api,/verifyManifestForOwnerReview\(env,manifestText,result\.manifest_sha256\)/);
 assert.match(api,/const existing=await env\.DB\.prepare\("SELECT id,status FROM social_batches WHERE id=\?"\)/);
 assert.match(api,/await env\.DB\.batch\(writes\)/);
 assert.match(api,/VALUES \(\?,'pending_owner_approval'/);
 assert.match(api,/publishing_authorized:false,provider_execution:"not_started"/);
 assert.match(api,/owner_approval_required:true/);
 assert.match(api,/status='approved_pending_handoff'/);
 assert.match(policy,/evaluateSocialWorkOrderFreshness/);
});
test("owner's one-file import remains optional, complete and truthful",()=>{
 assert.match(html,/id="ewm-complete-image-package"/);
 assert.match(html,/id="ewm-complete-image-file"/);
 assert.match(html,/complete-image-package\.mjs\?v=20261031-complete-post1/);
 assert.match(ui,/action:"prepare_complete_image_post"/);
 assert.match(ui,/owner_approval_required!==true/);
 assert.match(ui,/data\.publishing_authorized!==false/);
 assert.match(ui,/provider_execution!=="not_started"/);
 assert.match(ui,/Nothing was approved, scheduled or published/);
 assert.doesNotMatch(ui,/createScheduledPost|publishPost|approve_batch|window\.confirm/);
});
