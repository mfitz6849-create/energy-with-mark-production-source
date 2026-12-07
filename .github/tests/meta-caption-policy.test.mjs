import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspectMetaCaption,inspectSavedFacebookLink,hasPublicExternalLink,
  FACEBOOK_ORGANIC_LINK_LIMIT} from "../../functions/meta-caption-policy.mjs";
import {planSocialExecution} from "../../functions/social-execution-controller.mjs";
import {validateVariant} from "../../functions/social-content-policy.mjs";
import {validateFinishedPostTransfer} from "../../functions/studio-finished-post-handoff.mjs";
const good={platform:"facebook",title:"Business solar energy checks",
 body:"Four ways to review energy use before purchasing a solar system. Search Energy With Mark for helpful free energy advice.",
 publish_at:"2026-11-22T10:00:00+11:00"};
const link={...good,body:good.body+" https://energywithmark.com.au/"};
const requested={requested:true,month:"2026-11",
 purpose:"Owner-selected high-value free-assessment launch campaign"};
const sha="a".repeat(64),other="b".repeat(64),now=new Date("2026-11-08T02:00:00Z");

test("Facebook and Instagram normal public captions use natural link-free wording",()=>{
 assert.equal(inspectMetaCaption(good).ok,true);
 assert.equal(inspectMetaCaption({...good,body:"Follow Energy With Mark for practical energy advice and workshop tips."}).ok,true);
 assert.equal(inspectMetaCaption({...good,platform:"instagram",body:"Search Energy With Mark or visit the link in our bio for free energy advice."}).ok,true);
 assert.equal(hasPublicExternalLink("Search Energy With Mark"),false);
});
test("No website address, short URL or external link silently appears in routine Facebook captions or comments",()=>{
 for(const sample of ["https://energywithmark.com.au/","www.energywithmark.com.au",
  "energywithmark.com.au","https://bit.ly/your-energy-check","https://linktr.ee/energywithmark"]){
  assert.equal(inspectMetaCaption({...link,body:good.body+" "+sample}).reason,
   "facebook_external_link_requires_reserved_campaign_review");
 }
 assert.equal(inspectMetaCaption({...good,first_comment:"Visit https://energywithmark.com.au"}).ok,false);
});
test("Instagram captions with direct website addresses are rejected upstream",()=>{
 assert.equal(inspectMetaCaption({...link,platform:"instagram"}).reason,
  "instagram_public_caption_must_use_profile_or_search_cta");
});
test("A special Facebook campaign must be explicitly labelled for owner review and the correct Melbourne month",()=>{
 const x=inspectMetaCaption({...link,facebook_link_campaign:requested});
 assert.equal(x.ok,true);assert.deepEqual(x.facebook_link_campaign,requested);
 assert.equal(inspectMetaCaption({...link,facebook_link_campaign:{...requested,month:"2026-12"}}).ok,false);
 assert.equal(inspectMetaCaption({...good,facebook_link_campaign:requested}).reason,"facebook_link_slot_unneeded");
 assert.equal(inspectMetaCaption({...link,facebook_link_campaign:{...requested,requested:false}}).ok,false);
});
test("The internal canonical website URL is not a public Facebook caption link",()=>{
 const fake={platform:"facebook",title:"Energy advice",body:good.body,
  cta_url:"https://energywithmark.com.au/",publish_at:good.publish_at};
 assert.equal(inspectMetaCaption(fake).has_external_link,false);
});
test("The scheduling controller safely holds all link posts until live quota is verified",()=>{
 const p={batch_id:"bf01",item_id:"one",action_key:sha,platform:"facebook",
  state:"approved_awaiting_schedule",publish_at:good.publish_at,
  facebook_public_link:true,facebook_link_month:"2026-11",
  facebook_link_campaign_requested:true};
 let v=planSocialExecution([p],{now});
 assert.equal(v.counts.schedule,0);
 assert.equal(v.items[0].action,"verify_facebook_monthly_link_allowance");
 assert.equal(v.facebook_link_policy.limit_per_calendar_month,2);
 v=planSocialExecution([{...p,facebook_link_campaign_requested:false}],{now});
 assert.equal(v.items[0].action,"request_owner_link_campaign_allocation");
});
test("A fresh provider-confirmed monthly count permits at most two links, including existing slots",()=>{
 const p={batch_id:"bf01",item_id:"one",action_key:sha,platform:"facebook",
  state:"approved_awaiting_schedule",publish_at:good.publish_at,
  facebook_public_link:true,facebook_link_month:"2026-11",
  facebook_link_campaign_requested:true};
 const budget={verified:true,month:"2026-11",used:1,observed_at:"2026-11-08T01:00:00Z"};
 const x=planSocialExecution([p,{...p,action_key:other,item_id:"two"}],{now,facebookLinkBudget:budget});
 assert.equal(x.counts.schedule,1);assert.equal(x.counts.hold,1);
 const y=planSocialExecution([p],{now,facebookLinkBudget:{...budget,used:2}});
 assert.equal(y.items[0].action,"facebook_monthly_external_link_limit_reached");
 const z=planSocialExecution([p],{now,facebookLinkBudget:{...budget,observed_at:"2026-11-06T00:00:00Z"}});
 assert.equal(z.items[0].action,"verify_facebook_monthly_link_allowance");
});
test("A previously reported schedule never gets rescheduled because of the new link rule",()=>{
 const a=planSocialExecution([{batch_id:"bf01",item_id:"one",action_key:sha,
  platform:"facebook",state:"scheduled_reported_unverified",publish_at:good.publish_at,
  facebook_public_link:true}],{now});
 assert.equal(a.counts.schedule,0);assert.equal(a.items[0].action,"provider_schedule_readback");
});
test("Existing saved caption identity is inspected without modifying approved posts",()=>{
 const x=inspectSavedFacebookLink({...link,facebook_link_campaign:requested});
 assert.equal(x.has_external_link,true);assert.equal(x.slot_requested,true);
 assert.equal(inspectSavedFacebookLink(good).has_external_link,false);
});
test("Legacy finished image validation refuses a casual Facebook website link",()=>{
 const base={platform:"facebook",account_id:"1205946702606091",
  title:good.title,body:good.body,hashtags:[],cta_url:"https://energywithmark.com.au/",
  asset_url:"https://energywithmark.com.au/api/social-post-media/"+sha+".png",
  asset_sha256:sha,rights_basis:"owner_created",
  rights_evidence:"Original image with a documented creator and rights.",alt_text:"Energy With Mark original solar graphic",
  publish_at:"2026-11-22T10:00:00+11:00",media_type:"image"};
 assert.equal(validateVariant(base,now).ok,true);
 assert.equal(validateVariant({...base,body:link.body},now).ok,false);
});
test("Completed v2 producer handoff keeps link-free meta public captions and internal URL separate",()=>{
 const source={source_id:"EWM_TEST_SOCIAL_CAPTION",sha256:sha,media_type:"image",format:"png",
  hosted:true,ambiguous_hash:false};
 const item={schema:"ewm-social-finished-post-v2",
  media:{source_id:source.source_id,sha256:sha,media_type:"image",format:"png",
   rights_basis:"owner_created",rights_evidence:"Original photography owned and documented by Energy With Mark."},
  creative:{concept:"Business energy advice",audience:"Australian property owners",objective:"Useful energy planning advice",
   cta_url:"https://energywithmark.com.au/",research:[{claim:"Australian businesses can review their energy use.",url:"https://energy.gov.au/",checked_at:"2026-11-07",recheck_by:"2027-01-31"}],caveats:[]},
  producer_qa:{status:"all_passed",media_sha256:sha,checked_at:"2026-11-08",
   evidence_ref:"/Energy With Mark/Social Media Studio/Test_Pass_Provenance.json",
   checks:{claims:true,rights:true,brand:true,media_playback:true,captions:true,accessibility:true,platform_format:true,safe_zones:true}},
  platform_posts:[{...good,account_id:"1205946702606091",alt_text:"Original business energy advice image",
   hashtags:[]}]};
 const result=validateFinishedPostTransfer(item,source,now);
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.variants[0].meta_external_link,false);
 assert.equal(result.variants[0].cta_url,"https://energywithmark.com.au/");
 item.platform_posts[0].body=link.body;
 assert.equal(validateFinishedPostTransfer(item,source,now).status,
  "facebook_external_link_requires_reserved_campaign_review");
 item.platform_posts[0].facebook_link_campaign=requested;
 const exception=validateFinishedPostTransfer(item,source,now);
 assert.equal(exception.ok,true,JSON.stringify(exception));
 assert.equal(exception.variants[0].facebook_link_campaign.requested,true);
});
test("CRM and guided approval UI preserve the campaign flag without rewriting captions",()=>{
 const read=x=>readFileSync(new URL("../../"+x,import.meta.url),"utf8");
 for(const path of ["workers/energy-with-mark-follow-up/src/finished-post-intake.js",
   "functions/api/crm/social-lifecycle.ts","crm/work/social-batch-review.mjs"])
  assert.match(read(path),/facebook_link_campaign/);
 assert.match(read("crm/work/social-batch-review.mjs"),/request one Facebook link slot/);
 assert.match(read("functions/social-execution-controller.mjs"),/verify_facebook_monthly_link_allowance/);
});
