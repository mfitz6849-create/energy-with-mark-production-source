// Short, source-backed recipient observation. Not a claim of AI/source verification or marketing consent.
const bad=/\b(?:NAT-\d{4,}|VIC-MFG-\d{2,}|ABN|NMI|kWh|unknown|unverified|omitted|not proof|contact page|contact form|contact details|phone number|website only|general enquiries|no suitable email|purpose hold|source notes|research dossier|needs checking|before sending|consent|permission|unsubscribe|rebate|grant|discount|incentive|may|might|could|guaranteed|will save)\b|https?:\/\/|@|[$%]|\d{3,}|[;:<>{}\[\]\n\r]/i;
const wordCount=v=>String(v).trim().split(/\s+/).filter(Boolean).length;
export function validateRecipientWhyFact(value){
 const fact=typeof value==="string"?value.trim().replace(/\.$/,""):"";
 if(fact.length<24||fact.length>145||wordCount(fact)<5||wordCount(fact)>23||
    bad.test(fact)||/[!?“”]/.test(fact))
  return {ok:false,error:"Use one short, plain, checked fact about what this business or group actually does. Do not include internal research, contact data, estimates, grants or guesses."};
 return {ok:true,fact};
}
export function melbourneSourceDay(now=new Date()){
 const d=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",day:"2-digit",month:"2-digit",year:"numeric"}).formatToParts(now).map(x=>[x.type,x.value]));
 return Date.UTC(Number(d.year),Number(d.month)-1,Number(d.day));
}
export function reviewRecipientWhy(data,now=new Date()){
 if(!data||typeof data!=="object"||Array.isArray(data))return {ok:false,error:"Choose a researched business."};
 if(Object.keys(data).some(x=>!["prospect_id","fact","source_url","source_checked_on","checked_exact_source","confirmed_fact_not_guess","confirm_research_only"].includes(x)))
  return {ok:false,error:"Only the checked source and customer-facing fact may be recorded."};
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(data.prospect_id||"")))
  return {ok:false,error:"Choose a valid saved business record."};
 const v=validateRecipientWhyFact(data.fact);
 if(!v.ok)return v;
 let u;
 try{u=new URL(String(data.source_url||""));}catch{return {ok:false,error:"Open and check the original HTTPS business source."};}
 if(u.protocol!=="https:"||u.username||u.password||u.hostname==="localhost"||!u.hostname.includes("."))
  return {ok:false,error:"Use the original public HTTPS source."};
 const checked=String(data.source_checked_on||"");
 const stamp=/^\d{4}-\d{2}-\d{2}$/.test(checked)?Date.parse(checked+"T00:00:00Z"):NaN;
 const today=melbourneSourceDay(now);
 if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==checked||
    stamp>today||today-stamp>90*86400000)
  return {ok:false,error:"Recheck the original source within the last 90 Melbourne calendar days."};
 if(data.checked_exact_source!==true||data.confirmed_fact_not_guess!==true||data.confirm_research_only!==true)
  return {ok:false,error:"Confirm the exact source and that the statement is factual, not marketing permission."};
 return {ok:true,value:{id:String(data.prospect_id).toLowerCase(),fact:v.fact,source_url:u.toString(),source_checked_on:checked}};
}
export function usableSavedWhy(detail,prospect,now=new Date()){
 if(!detail||detail.kind!=="checked_outreach_reason_v1"||detail.research_only!==true||
  detail.marketing_permission_granted!==false||
  !(detail.owner_checked===true||
    (detail.owner_checked===false&&detail.automation_source_verified===true&&
     detail.source_verification_method==="official_webpage")))return null;
 const check=reviewRecipientWhy({
  prospect_id:prospect.id,fact:detail.fact,source_url:detail.source_url,
  source_checked_on:detail.source_checked_on,checked_exact_source:true,
  confirmed_fact_not_guess:true,confirm_research_only:true
 },now);
 if(!check.ok)return null;
 try{
  const expected=new URL(String(prospect.source_url||""));
  if(expected.toString()!==check.value.source_url&&
     new URL(String(prospect.contact_address_source_url||"")).toString()!==check.value.source_url)return null;
 }catch{return null;}
 return check.value;
}
