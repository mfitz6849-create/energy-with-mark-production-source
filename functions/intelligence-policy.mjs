// Shared, bounded intelligence intake policy. Input is untrusted even when sent internally.
// This module never grants marketing permission, approves claims or performs an external action.
const trustedHosts=[
 "business.gov.au","energy.gov.au","cer.gov.au","aer.gov.au","accc.gov.au",
 "dcceew.gov.au","energy.vic.gov.au","solar.vic.gov.au","sport.vic.gov.au",
 "energy.nsw.gov.au","nsw.gov.au","vic.gov.au",
 "qld.gov.au","wa.gov.au","sa.gov.au","tas.gov.au","nt.gov.au","act.gov.au"
];
const categories=new Set(["grant","rebate","regulation","industry","technology","market","operations"]);
const sectors=new Set(["general","home","business","manufacturing","hospitality","agriculture","clubs","refrigeration"]);
const jurisdictions=new Set(["Australia","National","New South Wales","Victoria","Queensland","Western Australia",
 "South Australia","Tasmania","Northern Territory","Australian Capital Territory"]);
const limits={title:150,summary:1300,excerpt:350,applicability:200};
const clean=(v,max)=>typeof v==="string"?v.trim().replace(/\s+/g," ").slice(0,max+1):"";
export function officialIntelligenceUrl(raw){
 try{
  const u=new URL(raw);
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||u.search)return null;
  const host=u.hostname.toLowerCase();
  if(!trustedHosts.some(h=>host===h||host.endsWith("."+h)))return null;
  if(u.pathname.length>350||u.pathname.includes(".."))return null;
  return u.href;
 }catch{return null}
}
export function validateIntelligenceFinding(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return {ok:false,reason:"invalid_record"};
 const title=clean(raw.title,limits.title),summary=clean(raw.summary,limits.summary);
 const excerpt=clean(raw.source_excerpt,limits.excerpt);
 const applicability=clean(raw.applicability,limits.applicability);
 const source_url=officialIntelligenceUrl(raw.source_url);
 const category=String(raw.category||"").trim().toLowerCase();
 const sector=String(raw.sector||"general").trim().toLowerCase();
 const jurisdiction=String(raw.jurisdiction||"Australia").trim();
 if(title.length<18||title.length>limits.title||summary.length<40||summary.length>limits.summary||
    excerpt.length<24||excerpt.length>limits.excerpt||!source_url||
    !categories.has(category)||!sectors.has(sector)||!jurisdictions.has(jurisdiction)||
    applicability.length>limits.applicability)return {ok:false,reason:"invalid_source_or_fields"};
 // Headline and summary are NOT publication-ready claims. Source excerpt is checked by server.
 return {ok:true,value:{title,summary,source_excerpt:excerpt,source_url,category,sector,
   jurisdiction,applicability:applicability||"General information; applicability requires specialist review"}};
}
export function intelligenceSourceContains(raw,excerpt){
 if(typeof raw!=="string"||typeof excerpt!=="string")return false;
 const plain=raw.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
  .replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/gi," ")
  .replace(/&amp;/gi,"&").replace(/&(?:quot|#34);/gi,'"')
  .replace(/&(?:rsquo|lsquo|#8217);/gi,"'").replace(/&(?:ndash|mdash);/gi,"-");
 const normalize=s=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
 return normalize(plain).includes(normalize(excerpt));
}
export function intelligenceAction(value){
 if(["grant","rebate","regulation"].includes(value.category))
  return {agent:"sales_growth",href:"/crm/acquisition/",priority:2,
   title:"Assess a verified-source funding or rule development",
   detail:"Check the actual eligibility, dates, business fit and lawful target audience. Then propose an accurate, relevant acquisition or advice improvement. Do not assert an offer is open or contact anyone."};
 if(["industry","market"].includes(value.category))
  return {agent:"sales_growth",href:"/crm/acquisition/",priority:2,
   title:"Turn a relevant industry development into a prospect opportunity",
   detail:"Identify real matching organisations and decision roles. Coordinate with the existing Prospect Intelligence programme; no contact or campaign is authorised by this assignment."};
 if(value.category==="technology")
  return {agent:"website_search",href:"/crm/agents/",priority:3,
   title:"Assess whether technical guidance needs updating",
   detail:"Check the evidence, practical applicability and current public website advice before proposing any content change. Do not publish unsupported claims."};
 return {agent:"system_steward",href:"/crm/agents/",priority:3,
  title:"Assess the source-backed business improvement",
  detail:"Confirm the actual impact and choose a safe, reversible internal improvement. Record the outcome and escalate any high-risk decision."};
}
export function parseIntelligencePackage(input){
 if(!input||input.schema!=="ewm-business-intelligence-v1"||
    !Array.isArray(input.findings)||input.findings.length<1||input.findings.length>3)
  return {ok:false,reason:"unsupported_intelligence_package"};
 const findings=input.findings.map(validateIntelligenceFinding);
 if(findings.some(x=>!x.ok))return {ok:false,reason:"invalid_intelligence_finding"};
 return {ok:true,findings:findings.map(x=>x.value)};
}
