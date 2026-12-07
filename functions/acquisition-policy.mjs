const states=new Set(["ACT","NSW","NT","QLD","SA","TAS","VIC","WA"]);
const sectors=new Set(["home","existing_solar","business","industrial","farm","club","community","partner"]);
const sources=new Set(["public_business_source","inbound_referral","partner_invitation","customer_reengagement","website","event"]);
const bases=new Set(["none","explicit_opt_in","requested_follow_up","partner_invitation","verified_business_relevance"]);
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export function boundedText(value,max,required=false){if(typeof value!=="string")return required?null:"";const s=value.trim();if((required&&!s)||s.length>max)return null;return s;}
export function normalizeEmail(value){const s=typeof value==="string"?value.trim().toLowerCase():"";return s&&s.length<=254&&emailPattern.test(s)?s:null;}
export function normalizePublicUrl(value){if(typeof value!=="string"||!value.trim())return null;try{const u=new URL(value.trim());if(u.protocol!=="https:"||u.username||u.password||u.hostname==="localhost"||/^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname))return null;return u.toString();}catch{return null;}}
export function validateProspect(input,now=new Date()){
 if(!input||typeof input!=="object")return{ok:false,error:"Provide a prospect record."};
 const org=boundedText(input.organization_name,160,true),sector=String(input.sector||""),source=String(input.source_type||""),sourceUrl=normalizePublicUrl(input.source_url);
 const checkedRaw=typeof input.source_checked_at==="string"?input.source_checked_at.trim():"";
 const checked=new Date(checkedRaw||NaN),basis=String(input.contact_basis||"none");
 const dayOnly=/^\d{4}-\d{2}-\d{2}$/.test(checkedRaw);
 const todayParts=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const todayLocal=Object.fromEntries(todayParts.map(x=>[x.type,x.value]));
 const melbourneDateUtc=Date.UTC(Number(todayLocal.year),Number(todayLocal.month)-1,Number(todayLocal.day));
 const checkedAt=checked.getTime();
 const sourceRecent=Number.isFinite(checkedAt)&&
   (dayOnly?
     checked.toISOString().slice(0,10)===checkedRaw&&checkedAt<=melbourneDateUtc&&melbourneDateUtc-checkedAt<=90*86400000:
     checkedAt<=now.getTime()&&now.getTime()-checkedAt<=90*86400000);
 const evidence=boundedText(input.contact_evidence||"",500),contactAddressSource=input.contact_address_source_url?normalizePublicUrl(input.contact_address_source_url):null,contactExpectation=boundedText(input.contact_expectation_evidence||"",500),email=input.contact_email?normalizeEmail(input.contact_email):null,website=input.website_url?normalizePublicUrl(input.website_url):null;
 if(!org||org.length<2)return{ok:false,error:"Add an organisation name up to 160 characters."};
 if(!sectors.has(sector)||!sources.has(source))return{ok:false,error:"Choose a supported sector and research source."};
 if(!sourceUrl)return{ok:false,error:"Use an accessible public HTTPS source URL."};
 if(!sourceRecent)return{ok:false,error:"Record a source checked within the last 90 days."};
 if(!bases.has(basis))return{ok:false,error:"Choose a supported contact permission basis."};
 if(input.contact_email&&!email)return{ok:false,error:"Enter one valid business email address."};
 if(input.website_url&&!website)return{ok:false,error:"Use a public HTTPS organisation website."};
 if(basis!=="none"&&(!evidence||evidence.length<4))return{ok:false,error:"Record the evidence for the contact permission basis."};
 if(basis==="verified_business_relevance"&&(!boundedText(input.contact_role,120,true)||!contactAddressSource||!contactExpectation||contactExpectation.length<12))return{ok:false,error:"Record the public source where the contact directly provided this address and why this message would be expected in their business role."};
 const state=input.state?String(input.state).toUpperCase():null,postcode=input.postcode?String(input.postcode).trim():null;
 if(state&&!states.has(state))return{ok:false,error:"Choose an Australian state or territory."};
 if(postcode&&!/^\d{4}$/.test(postcode))return{ok:false,error:"Use a four-digit Australian postcode."};
 const facts=boundedText(input.verified_facts,1200,true),hyp=boundedText(input.hypotheses||"",1200);
 if(!facts)return{ok:false,error:"Separate and record the verified public facts."};if(hyp===null)return{ok:false,error:"Keep hypotheses to 1,200 characters."};
 return{ok:true,value:{organization_name:org,contact_name:boundedText(input.contact_name||"",120)||null,contact_email:email,
 contact_role:boundedText(input.contact_role||"",120)||null,website_url:website,sector,state,postcode,source_type:source,source_url:sourceUrl,
 source_checked_at:checked.toISOString(),verified_facts:facts,hypotheses:hyp,contact_basis:basis,contact_evidence:evidence,contact_address_source_url:contactAddressSource,contact_expectation_evidence:contactExpectation,
 contact_basis_checked_at:basis==="none"?null:now.toISOString()}};
}
export function evaluateOutreachEligibility(p,c,now=new Date()){
 const reasons=[];
 if(!p||Number(p.contact_suppressed)===1)reasons.push("Contact is suppressed.");
 if(!c||!["draft","active"].includes(c.status))reasons.push("Campaign is paused or complete.");
 if(c&&c.channel!=="email")reasons.push("No verified provider route is available for this channel.");
 if(!p?.contact_email)reasons.push("A verified business email is not recorded.");
 if(!p?.source_url||!Number.isFinite(Date.parse(p.source_checked_at))||now.getTime()-Date.parse(p.source_checked_at)>90*86400000)reasons.push("Research source needs a current review.");
 if(!["explicit_opt_in","requested_follow_up","partner_invitation","verified_business_relevance"].includes(p?.contact_basis))reasons.push("No recorded eligible contact basis.");
 if(!p?.contact_evidence||p.contact_evidence.trim().length<4)reasons.push("Contact-basis evidence is missing.");
 if(p?.contact_basis==="verified_business_relevance"&&(!p.contact_role||!p.contact_address_source_url||!p.contact_expectation_evidence||p.contact_expectation_evidence.trim().length<12))reasons.push("Direct address source, relevant role and expected-message evidence are incomplete.");
 return{eligible:reasons.length===0,reasons,checked_at:now.toISOString(),automatic_send:false};
}
// Approved owner standard: Who, What, Why, When, How in one friendly short email.
// Keep the standard deterministic and fail closed when research is not fit to show a customer.
// This is not an AI generator or a substitute for independent contact-law review.
export const ACQUISITION_EMAIL_STANDARD=Object.freeze({
 questions:["who","what","why","when","how"],reading_level:"Australian Years 5–7",
 preferred_body_words_min:55,preferred_body_words_max:100,
 max_observation_words:23,unverified_claims_allowed:false,
 approval_required:true
});
const internalResearch=/^(?:research\s*id\b|existing crm relationship\b)|\b(?:NAT-\d{4,}|VIC-MFG-\d{2,}|ABN\b|NMI\b|kWh\b|unverified\b|unknown\b|omitted\b|not proof\b|no suitable email\b|purpose hold\b|grant allocation\b|source notes\b|research dossier\b|needs checking\b|before sending\b|contact page\b|contact form\b|contact details\b|phone number\b|website only\b|general enquiries\b|unsolicited marketing\b|hypothes[ie]s\b|consent\b|rebate\b|discount\b|incentive\b|grant\b|may\b|might\b|could\b)\b|https?:\/\/|@|\[[^\]]*\]|\d{3,}|[;:]/i;
const words=str=>String(str||"").trim().split(/\s+/).filter(Boolean);
function checkedCustomerObservation(p){
 const raw=boundedText(p?.source_type==="customer_reengagement"?p?.verified_facts:(p?.outreach_why_fact||p?.verified_facts),1200,true);
 if(!raw)throw new Error("The business needs a verified reason before an email can be prepared.");
 if(p?.source_type==="customer_reengagement"){
  const match=/^Existing CRM relationship:\s*(.+?)\.*$/.exec(raw);
  const interest=match?.[1]?.trim().replace(/\.$/,"");
  if(!interest||/^prior enquiry$/i.test(interest)||interest.length>70||words(interest).length>12||
    /(?:no|not)\s+(?:interest|consent)|https?:\/\/|@|[;:<>]|\b(?:NAT-|ABN|NMI|unknown|unverified)\b/i.test(interest))
    throw new Error("Confirm the customer's earlier enquiry and the exact subject before drafting a follow-up.");
  return {text:"You got in touch before about "+interest+".",kind:"existing_customer_enquiry"};
 }
 const fact=raw.trim().replace(/[.!?]$/,"");
 if(fact.length<24||fact.length>145||words(fact).length<5||
    words(fact).length>ACQUISITION_EMAIL_STANDARD.max_observation_words||
    internalResearch.test(fact)||/[!?“”\n\r]/.test(fact))
  throw new Error("The saved research note is not fit for a personal email. First record one short, verified fact about the recipient's work, site or service. Leave internal IDs, warnings and unverified claims out.");
 const sentence=/^The\s/.test(fact)?"the"+fact.slice(3):/^Your\s/.test(fact)?"your"+fact.slice(4):fact;
 return {text:"I read that "+sentence+".",kind:"checked_business_fact"};
}
function greeting(p){
 const raw=String(p?.contact_name||"").trim();
 const first=raw.split(/\s+/)[0]||"";
 if(!/^[\p{L}][\p{L}'-]{0,27}$/u.test(first)||/^(owner|manager|admin|office|team|enquiries|contact|customer|support|sales|hello)$/i.test(first))
  return "Hi there,";
 return "Hi "+first+",";
}
export function createPersonalizedDraft(p,c,unsubscribeUrl){
 const org=boundedText(p?.organization_name,160,true);
 const cta=normalizePublicUrl(c?.cta_url),unsub=normalizePublicUrl(unsubscribeUrl);
 if(!org||!cta||!unsub)throw new Error("A checked recipient, company link and unsubscribe link are required.");
 // Never insert a raw, multi-claim research dossier or an inferred electricity bill into a prospect message.
 const detail=checkedCustomerObservation(p);
 const destination=new URL(p?.sector==="home"||p?.sector==="existing_solar"?cta:
  "https://energywithmark.com.au/free-assessment/?request=assessment");
 destination.searchParams.delete("ewm_campaign");
 if(typeof c.id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.id))
  destination.searchParams.set("ewm_campaign",c.id.toLowerCase());
 const residential=["home","existing_solar"].includes(p?.sector);
 const businessAngle=residential?
  "A free bill review can help explain whether solar or a battery is worth considering for your home.":
  p?.sector==="industrial"?
  "Equipment and operating hours can affect which electricity plan or energy upgrade is worth considering.":
  p?.sector==="farm"?
  "The timing of pumps, refrigeration or other equipment, where relevant, can affect what is worth considering.":
  p?.sector==="club"||p?.sector==="community"?
  "Facility operating hours and who holds the electricity account are worth checking before recommending changes.":
  /bakery|bread|cakes|pies/i.test(String(p?.organization_name||"")+" "+detail.text)?
  "For bakeries, equipment and refrigeration can affect when electricity is used; the bill is the place to start.":
  "Your electricity plan and the timing of business power use are worth reviewing before considering solar or a battery.";
 const message=[
  greeting(p),"",
  "I'm Mark from Energy With Mark. "+detail.text,"",
  businessAngle+" I offer a free, no-obligation look at one recent electricity bill, with plain-English advice. If nothing needs changing, I'll say so.","",
  "Would a free bill review be useful? Simply reply to this email, or start here: "+destination.toString(),
  "","If you don't want another marketing email from me, unsubscribe here: "+unsub
 ];
 const body=message.join("\n");
 const main=message.slice(0,7).join(" ").replace(/https:\/\/\S+/g,"");
 const count=words(main).length;
 if(count<ACQUISITION_EMAIL_STANDARD.preferred_body_words_min||
    count>ACQUISITION_EMAIL_STANDARD.preferred_body_words_max)
  throw new Error("The proposed email needs a shorter, simpler verified fact before it can be prepared.");
 return {subject:residential?"A quick energy question":
  (org.length<=126?org+" — a quick electricity bill question":"A quick electricity bill question"),
  body,quality:{standard:"ewm-five-questions-v1",reading_target:ACQUISITION_EMAIL_STANDARD.reading_level,
   who:true,what:true,why:true,when:true,how:true,source_detail_kind:detail.kind,
   main_message_word_count:count,individual_owner_approval_required:true,
   source_specific_reason_separately_reviewed:Boolean(p?.outreach_why_fact),
   source_facts_independently_reverified_by_generator:false}};
}

export function evaluateReengagementReview(record){
 if(!record||typeof record!=="object")return{eligible_for_reengagement:false,eligibility_code:"invalid_record",eligibility_reason:"Record data is incomplete."};
 if(!["enquiry","opportunity","legacy_record"].includes(record.record_type))return{eligible_for_reengagement:false,eligibility_code:"unsupported_record_type",eligibility_reason:"This relationship record type is not eligible for re-engagement review."};
 if(record.record_type==="legacy_record")return{eligible_for_reengagement:false,eligibility_code:"legacy_permission_review",eligibility_reason:record.legacy_permission_status==="verified"?"Legacy contact suppression is preserved; verify current permission in the canonical CRM.":"Legacy contact permission is unverified; no contact is allowed."};
 if(Number(record.do_not_contact)===1)return{eligible_for_reengagement:false,eligibility_code:"global_suppression",eligibility_reason:"Global do-not-contact suppression is active."};
 if(Number(record.has_inbox_reply)===1||Number(record.has_customer_activity)===1)return{eligible_for_reengagement:false,eligibility_code:"customer_activity",eligibility_reason:"A later customer reply, booking, decline or complaint needs owner review first."};
 const stage=String(record.opportunity_stage||"").trim().toLowerCase();
 if(["closed_not_proceeding","declined"].includes(stage))return{eligible_for_reengagement:false,eligibility_code:"closed_or_declined",eligibility_reason:"The opportunity is closed or declined; review the history before any future contact."};
 if(!record.enquiry_id)return{eligible_for_reengagement:false,eligibility_code:"permission_history_missing",eligibility_reason:"No enquiry permission record is linked to this relationship."};
 if(Number(record.marketing_consent)!==1||!record.marketing_consent_recorded_at)return{eligible_for_reengagement:false,eligibility_code:"marketing_permission_missing",eligibility_reason:"Recorded marketing permission is missing."};
 if(Number(record.contact_consent)!==1)return{eligible_for_reengagement:false,eligibility_code:"service_permission_missing",eligibility_reason:"Recorded contact permission is missing."};
 if(record.contact_preference!=="email")return{eligible_for_reengagement:false,eligibility_code:"different_contact_preference",eligibility_reason:"The recorded contact preference is not email."};
 if(!normalizeEmail(record.email))return{eligible_for_reengagement:false,eligibility_code:"email_missing",eligibility_reason:"A valid email address is not recorded."};
 return{eligible_for_reengagement:true,eligibility_code:"eligible_email_review",eligibility_reason:"Recorded email permissions are present; add to owner review."};
}
