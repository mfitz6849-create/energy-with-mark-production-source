// Conservative, privacy-minimised attribution for the owner-approved
// Manychat Free pilot. This is never proof of a Messenger contact, an opt-in,
// or a provider-verified conversion; only a self-reported website referral.
// No Messenger IDs, names, cookies, access tokens or raw URLs are accepted.
const CAMPAIGNS=Object.freeze({
  fb_check_v1:Object.freeze({
    source:"manychat",medium:"messenger",channel:"facebook_messenger",
    purpose:"requested_energy_check"
  }),
  ig_check_v1:Object.freeze({
    source:"instagram",medium:"dm",channel:"instagram_dm",
    purpose:"requested_energy_check"
  }),
});
export const MANYCHAT_FREE_PILOT_LINK=
 "https://energywithmark.com.au/free-assessment/?request=assessment"+
 "&utm_source=manychat&utm_medium=messenger&utm_campaign=fb_check_v1#enquire";
export const MANYCHAT_INSTAGRAM_PILOT_LINK=
 "https://energywithmark.com.au/free-assessment/?request=assessment"+
 "&utm_source=instagram&utm_medium=dm&utm_campaign=ig_check_v1#enquire";

export function socialMessagingReferral(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const keys=["utm_source","utm_medium","utm_campaign"];
 if(keys.some(k=>typeof raw[k]!=="string"||raw[k].length>60))return null;
 const definition=Object.prototype.hasOwnProperty.call(CAMPAIGNS,raw.utm_campaign)?
  CAMPAIGNS[raw.utm_campaign]:null;
 if(!definition||raw.utm_source!==definition.source||
  raw.utm_medium!==definition.medium)return null;
 return {
  channel:definition.channel,provider:"manychat",campaign:raw.utm_campaign,
  purpose:definition.purpose,
  evidence_class:"visitor_supplied_website_campaign_labels",
  provider_conversation_verified:false,
  consent_not_inferred:true,
 };
}
