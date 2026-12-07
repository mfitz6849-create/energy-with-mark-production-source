import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {MANYCHAT_FREE_PILOT_LINK,MANYCHAT_INSTAGRAM_PILOT_LINK,socialMessagingReferral}
 from "../../functions/social-messaging-referral.mjs";

const valid={
 utm_source:"manychat",utm_medium:"messenger",utm_campaign:"fb_check_v1"
};
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");

test("Free Messenger pilot URL opens the existing assessment form with only public campaign labels",()=>{
 const u=new URL(MANYCHAT_FREE_PILOT_LINK);
 assert.equal(u.origin,"https://energywithmark.com.au");
 assert.equal(u.pathname,"/free-assessment/");
 assert.equal(u.searchParams.get("request"),"assessment");
 assert.equal(u.hash,"#enquire");
 assert.deepEqual(Object.fromEntries(["utm_source","utm_medium","utm_campaign"]
  .map(k=>[k,u.searchParams.get(k)])),valid);
 assert.equal([...u.searchParams.keys()].length,4);
});

test("Attribution is clearly labelled visitor-reported, not provider-verified or opt-in",()=>{
 const x=socialMessagingReferral(valid);
 assert.equal(x.channel,"facebook_messenger");
 assert.equal(x.provider,"manychat");
 assert.equal(x.campaign,"fb_check_v1");
 assert.equal(x.evidence_class,"visitor_supplied_website_campaign_labels");
 assert.equal(x.provider_conversation_verified,false);
 assert.equal(x.consent_not_inferred,true);
 assert.deepEqual(Object.keys(x).sort(),[
  "campaign","channel","consent_not_inferred","evidence_class",
  "provider","provider_conversation_verified","purpose"].sort());
 assert.equal(JSON.stringify(x).includes("facebook_id"),false);
});

test("Random URLs, altered source, incorrect channel, and fake contact IDs cannot create campaign attribution",()=>{
 for(const x of [
  null,{},[],{...valid,utm_source:"facebook"},
  {...valid,utm_medium:"email"},
  {...valid,utm_campaign:"other_campaign"},
  {...valid,utm_campaign:"ig_check_v1"},
  {...valid,utm_source:"instagram"},
  {utm_source:"instagram",utm_medium:"messenger",utm_campaign:"ig_check_v1"},
  {utm_source:"manychat",utm_medium:"dm",utm_campaign:"ig_check_v1"},
  {...valid,utm_campaign:"../../etc/passwd"},
  {...valid,utm_campaign:"x".repeat(61)},
  {...valid,utm_source:["manychat"]},
 ]){
  assert.equal(socialMessagingReferral(x),null,JSON.stringify(x));
 }
});

test("The public form only passes the exact user-chosen pilot label during voluntary submission",()=>{
 const site=read("site.js");
 assert.match(site,/messengerPilotReferral/);
 assert.match(site,/campaignSource=continuation.get\("utm_source"\)/);
 assert.match(site,/campaignMedium=continuation.get\("utm_medium"\)/);
 assert.match(site,/campaignName=continuation.get\("utm_campaign"\)/);
 assert.match(site,/facebookCheckReferral=campaignSource==="manychat"/);
 assert.match(site,/instagramCheckReferral=campaignSource==="instagram"/);
 assert.match(site,/campaignMedium==="dm"&&campaignName==="ig_check_v1"/);
 assert.match(site,/if\(messengerPilotReferral\)intake.social_referral=messengerPilotReferral/);
 assert.match(site,/form\?\.addEventListener\("submit"/);
 assert.doesNotMatch(site,/messenger_user_id|messenger_contact_id|manychat_api_key/);
});

test("The existing CRM records the campaign only on a consented public enquiry",()=>{
 const server=read("functions/api/enquiries.ts");
 assert.match(server,/import \{socialMessagingReferral\}/);
 assert.match(server,/const socialReferral = socialMessagingReferral\(body.social_referral\)/);
 assert.match(server,/social_referral: value.socialReferral/);
 assert.match(server,/source: "public_website"/);
 assert.match(server,/body.consent !== "yes"/);
 assert.match(server,/marketingConsent, assessmentAiHandoffConsent, reference, occurredAt, socialReferral/);
 assert.match(server,/visitor-reported Facebook Messenger CHECK campaign/);
 assert.doesNotMatch(server,/autoOptInManychat|manychat_contact_create|facebook_message_send/);
});

test("User stays on the existing free-assessment path with a separate optional marketing opt-in",()=>{
 const page=read("free-assessment/index.html");
 assert.match(page,/id="enquiry-form"/);
 assert.match(page,/name="consent"[^>]*required/);
 assert.match(page,/name="marketing_consent"/);
 assert.match(page,/site\.js\?v=20261108-dual-messenger-attribution1/);
 const privacy=read("privacy/index.html");
 assert.match(privacy,/website does not automatically copy your Facebook Messenger or Instagram profile/);
});

test("The staged automation is inbound-only, bounded to Free, and blocked until owner OAuth",()=>{
 const doc=read("docs/social/MANYCHAT_FREE_MESSENGER_PILOT_2026-11-08.md");
 assert.match(doc,/EWM_FB_CHECK_FREE_V1/);
 assert.match(doc,/Manychat Free/);
 assert.match(doc,/25 active contacts\/month/);
 assert.match(doc,/Reply \*\*STOP\*\*/);
 assert.match(doc,/awaiting_owner_facebook_authorisation/);
 assert.match(doc,/No cold DMs/);
 assert.match(doc,/No automatic promotional reminder/);
 assert.match(doc,/cannot be activated from the backend/);
});

test("Owner Social workspace exposes a single honest setup job, without claiming OAuth or inbox sync",()=>{
 const owner=read("crm/social/index.html");
 const page=read("crm/social/messenger-pilot/index.html");
 const js=read("crm/social/messenger-pilot/pilot.js");
 assert.match(owner,/href="\/crm\/social\/messenger-pilot\/"/);
 assert.match(page,/Owner-reported status/);
 assert.match(page,/Instagram CHECK/);
 assert.match(page,/https:\/\/app\.manychat\.com\/fb1205946702606091\/cms/);
 assert.match(page,/1205946702606091/);
 assert.match(page,/EWM|Energy With Mark/);
 assert.match(page,/No unsolicited messages/);
 assert.match(page,/fb_check_v1/);
 assert.match(page,/ig_check_v1/);
 assert.match(page,/pilot-instagram-url/);
 assert.match(js,/navigator.clipboard.writeText/);
 assert.doesNotMatch(js,/fetch\(|localStorage|XMLHttpRequest|postMessage\(/);
});

test("Instagram CHECK link uses the exact approved separate DM campaign",()=>{
 const u=new URL(MANYCHAT_INSTAGRAM_PILOT_LINK);
 assert.equal(u.origin,"https://energywithmark.com.au");
 assert.equal(u.pathname,"/free-assessment/");
 assert.equal(u.searchParams.get("request"),"assessment");
 assert.equal(u.hash,"#enquire");
 assert.deepEqual(Object.fromEntries(["utm_source","utm_medium","utm_campaign"]
  .map(k=>[k,u.searchParams.get(k)])),{
   utm_source:"instagram",utm_medium:"dm",utm_campaign:"ig_check_v1"
  });
 assert.equal([...u.searchParams.keys()].length,4);
});

test("Instagram CHECK is allowed only with matching source, medium, campaign",()=>{
 const value={utm_source:"instagram",utm_medium:"dm",utm_campaign:"ig_check_v1"};
 const x=socialMessagingReferral(value);
 assert.deepEqual(x,{
  channel:"instagram_dm",provider:"manychat",campaign:"ig_check_v1",
  purpose:"requested_energy_check",
  evidence_class:"visitor_supplied_website_campaign_labels",
  provider_conversation_verified:false,consent_not_inferred:true
 });
 for(const spoof of [
  {...value,utm_source:"manychat"},
  {...value,utm_medium:"messenger"},
  {...value,utm_campaign:"fb_check_v1"},
  {...value,utm_campaign:"ig_check_v2"},
  {...value,utm_source:"https://instagram.com"},
  {...value,utm_medium:["dm"]},
 ]){
  assert.equal(socialMessagingReferral(spoof),null,JSON.stringify(spoof));
 }
});

test("Both public campaigns remain distinct at submission and in CRM",()=>{
 const site=read("site.js");
 const server=read("functions/api/enquiries.ts");
 assert.match(site,/instagramCheckReferral/);
 assert.match(site,/facebookCheckReferral/);
 assert.match(site,/if\(messengerPilotReferral\)intake.social_referral=messengerPilotReferral/);
 assert.match(server,/visitor-reported Instagram CHECK campaign/);
 assert.match(server,/visitor-reported Facebook Messenger CHECK campaign/);
 assert.match(server,/value.socialReferral\?\.channel==="instagram_dm"/);
 assert.match(server,/value.socialReferral\?\.channel==="facebook_messenger"/);
 assert.match(server,/consent_scope: "respond_to_this_enquiry"/);
 assert.match(server,/marketing_consent: value.marketingConsent/);
});
