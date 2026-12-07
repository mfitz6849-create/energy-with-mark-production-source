// Energy With Mark: producer-side public caption routing for Meta.
// This is a transport/visibility rule, NOT a second creative content QA.
// The canonical website URL in the PRIVATE creative brief is never a public
// caption or a monthly Facebook link-slot consumption.
export const FACEBOOK_ORGANIC_LINK_LIMIT=2;
export const META_LINK_FREE_DEFAULT=Object.freeze({
  facebook:"Search Energy With Mark for free solar, battery and energy advice.",
  instagram:"Search Energy With Mark for free energy advice.",
  facebook_reel:"Follow Energy With Mark for practical solar and battery advice."
});
const LINK=/(?:\b(?:https?:\/\/|www\.)[^\s<>"'()[\]]+|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|au|co|io|me|gov|edu|info|site|app|link|online|shop|tv|ly|nz|uk|xyz)\b(?:\/[^\s<>"']*)?)/iu;
const MONTH=/^\d{4}-(?:0[1-9]|1[0-2])$/;
const control=x=>typeof x==="string"&&!/[\u0000-\u001f\u007f]/u.test(x);
const melbourneMonth=iso=>{
  const time=Date.parse(iso);
  if(!Number.isFinite(time))return null;
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
    timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit"
  }).formatToParts(new Date(time)).filter(x=>x.type!=="literal").map(x=>[x.type,x.value]));
  return parts.year+"-"+parts.month;
};
export function hasPublicExternalLink(...strings){
 return strings.some(x=>control(x)&&LINK.test(x));
}
export function inspectMetaCaption({platform,title="",body="",first_comment="",
  pinned_comment="",comments=null,publish_at="",facebook_link_campaign=null}={}){
 // There is no approved comment-publishing transport yet. Never silently
 // drop supplied comment copy or use a comment to evade a Page link limit.
 if(String(first_comment||"").trim()||String(pinned_comment||"").trim()||
    (Array.isArray(comments)&&comments.length))
  return {ok:false,reason:"meta_comments_not_supported_in_finished_post"};
 const hasLink=hasPublicExternalLink(title,body);
 if(platform==="instagram"&&hasLink)return {ok:false,reason:"instagram_public_caption_must_use_profile_or_search_cta"};
 if(platform!=="facebook"){
  if(facebook_link_campaign)return {ok:false,reason:"facebook_link_campaign_wrong_platform"};
  return {ok:true,has_external_link:hasLink,facebook_link_campaign:null};
 }
 const month=melbourneMonth(publish_at);
 if(facebook_link_campaign){
  if(!hasLink)return {ok:false,reason:"facebook_link_slot_unneeded"};
  if(!month||!MONTH.test(facebook_link_campaign.month)||
    facebook_link_campaign.month!==month||
    facebook_link_campaign.requested!==true||
    !control(facebook_link_campaign.purpose)||
    facebook_link_campaign.purpose.trim().length<12||
    facebook_link_campaign.purpose.trim().length>180)
   return {ok:false,reason:"facebook_link_slot_request_incomplete"};
 }
 if(hasLink&&!facebook_link_campaign)
  return {ok:false,reason:"facebook_external_link_requires_reserved_campaign_review"};
 return {ok:true,has_external_link:hasLink,
  facebook_link_campaign:facebook_link_campaign?
   {requested:true,month,purpose:facebook_link_campaign.purpose.trim()}:null};
}
export function inspectSavedFacebookLink(item){
 if(item?.platform!=="facebook")return {has_external_link:false,link_month:null,slot_requested:false};
 const has_external_link=hasPublicExternalLink(item.title||"",item.body||"",
  item.first_comment||"");
 const month=melbourneMonth(item.publish_at);
 const request=item.facebook_link_campaign;
 return {has_external_link,link_month:month,
  slot_requested:Boolean(has_external_link&&request?.requested===true&&request.month===month)};
}
