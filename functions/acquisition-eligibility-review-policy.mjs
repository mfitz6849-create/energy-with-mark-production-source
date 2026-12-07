// ACMA-aligned, owner-asserted case-specific evidence review for conspicuously published work addresses.
// This is NOT an automated legal determination. It does not send, draft or activate a campaign.
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORIGINAL_RESEARCH_ID=/^intake-research-[0-9a-f]{32}$/i;
const description=(value,max,min)=>typeof value==="string"&&value.trim().length>=min&&value.trim().length<=max?value.trim():null;
function melbourneDay(now){
 const p=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const kv=Object.fromEntries(p.map(x=>[x.type,x.value]));
 return Date.UTC(Number(kv.year),Number(kv.month)-1,Number(kv.day));
}
export function evaluateCaseSpecificPublicationReview(input,now=new Date()){
 if(!input||typeof input!=="object"||Array.isArray(input))return {ok:false,error:"Select a saved researched business and a specific review."};
 if(Object.keys(input).some(key=>![
  "prospect_id","source_checked_on","message_topic","recipient_role_relevance","publication_agreement_evidence",
  "source_visible_with_agreement","no_solicitation_notice","checked_suppression","confirmed_sender_unsubscribe",
  "confirmed_no_automatic_sending"
 ].includes(key)))return {ok:false,error:"Unexpected contact review information."};
 if(!ID.test(String(input.prospect_id||""))&&!ORIGINAL_RESEARCH_ID.test(String(input.prospect_id||"")))return {ok:false,error:"Choose the exact saved researched organisation."};
 const checked=String(input.source_checked_on||"").trim();
 const checkedAt=/^\d{4}-\d{2}-\d{2}$/.test(checked)?Date.parse(checked+"T00:00:00Z"):NaN;
 const today=melbourneDay(now);
 if(!Number.isFinite(checkedAt)||new Date(checkedAt).toISOString().slice(0,10)!==checked||
   checkedAt>today||today-checkedAt>90*86400000)
  return {ok:false,error:"Recheck the published business contact within the last 90 Melbourne calendar days."};
 const message=description(input.message_topic,280,25);
 const relevance=description(input.recipient_role_relevance,500,35);
 const agreement=description(input.publication_agreement_evidence,400,25);
 if(!message||!relevance||!agreement)return {ok:false,error:"Record the intended message, why it relates to this exact recipient's work, and why publication appears authorised."};
 if(input.source_visible_with_agreement!==true||input.no_solicitation_notice!==false||
    input.checked_suppression!==true||input.confirmed_sender_unsubscribe!==true||input.confirmed_no_automatic_sending!==true)
  return {ok:false,error:"Complete the original source, no-solicitation, suppression and sender/unsubscribe checks before recording a consent basis."};
 return {ok:true,value:{
  id:String(input.prospect_id).toLowerCase(),checked,topic:message,relevance,agreement,
  basis:"verified_business_relevance",owner_reported:true,
  automatic_send:false,independent_legal_verification:false
 }};
}
