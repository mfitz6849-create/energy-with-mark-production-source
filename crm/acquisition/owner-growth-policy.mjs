// Owner-facing acquisition decision support. No legal consent determination, sending, or CRM writes.
const VALID=new Set(["business","industrial","farm","club","community","home","existing_solar","partner"]);
const SECTOR={
 industrial:"Manufacturing and workshops",business:"Business premises",farm:"Farms and rural properties",
 club:"Sporting clubs",community:"Community organisations",home:"Homes",existing_solar:"Existing solar owners",partner:"Business partners"
};
const STATE={VIC:"Victoria",NSW:"New South Wales",ACT:"ACT",QLD:"Queensland",SA:"South Australia",TAS:"Tasmania",WA:"Western Australia",NT:"Northern Territory"};
const clean=(v,fallback="Not recorded",limit=600)=>typeof v==="string"&&v.trim()?v.trim().slice(0,limit):fallback;
const nowMs=v=>{const s=String(v||"").trim();const n=Date.parse(/^\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d/.test(s)?s.replace(" ","T")+"Z":s);return Number.isFinite(n)?n:null;};
const safeURL=value=>{try{const u=new URL(String(value||""));return u.protocol==="https:"&&!u.username&&!u.password&&u.hostname.includes(".")&&!/^(localhost|127\.|10\.|192\.168\.)/.test(u.hostname)?u.toString():null;}catch{return null;}};
const contactBasis=new Set(["explicit_opt_in","requested_follow_up","partner_invitation","verified_business_relevance"]);
function reviewedProspect(p,now){
 const checked=nowMs(p?.source_checked_at);
 // Date-only owner research is stored at 00:00 UTC, which can be ahead of the
 // real clock early in the same Melbourne morning. Compare those calendar days.
 const dateOnlyStamp=/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/.test(String(p?.source_checked_at||""));
 const localParts=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const local=Object.fromEntries(localParts.map(x=>[x.type,x.value]));
 const localMidnightUtc=Date.UTC(Number(local.year),Number(local.month)-1,Number(local.day));
 const days=checked===null?null:dateOnlyStamp?
  Math.round((localMidnightUtc-checked)/86400000):Math.ceil((now.getTime()-checked)/86400000);
 const fresh=days!==null&&days>=0&&days<=90;
 const publicSource=safeURL(p?.source_url);
 const fact=clean(p?.verified_facts,"",1200);
 const businessEmail=typeof p?.contact_email==="string"&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(p.contact_email.trim());
 const suppressed=Number(p?.contact_suppressed)===1||p?.status==="disqualified";
 const roleRelevance=p?.contact_basis!=="verified_business_relevance"||(
    clean(p?.contact_role,"")===""?false:!!safeURL(p?.contact_address_source_url)&&clean(p?.contact_expectation_evidence,"").length>=12
 );
 const basis=contactBasis.has(p?.contact_basis)&&clean(p?.contact_evidence,"").length>=4&&roleRelevance;
 const factSupported=!!publicSource&&!!fact&&fresh;
 let state="research",label="Research needs a source review",next="Verify current facts, identity and sector before preparing contact research.";
 if(suppressed){state="hold";label="Do not contact";next="Preserve the suppression; use internal research only.";}
 else if(!factSupported){state="research";label="Check the original research";next="Recheck the public source, publication date and factual claims.";}
 else if(!businessEmail){state="research";label="Relevant business research — contact not established";next="Investigate a genuine lawful way to reach this business; do not assume phone or email permission.";}
 else if(!basis){state="permission";label="Email found — permission check needed";next="Check actual address source, recipient role, specific lawful contact basis, no-solicitation, and suppression evidence before preparing outreach.";}
 else{state="review";label="Evidence recorded — legal review still required";next="Review case-specific Australian Spam Act eligibility, role relevance, conspicuous publication where relied upon, opt-outs and sender/unsubscribe before considering a draft.";}
 const sector=VALID.has(p?.sector)?SECTOR[p.sector]:"Other property or organisation";
 const reason=factSupported?"The saved research describes a relevant organisation, but neither its future savings nor its purchasing intent is verified.":
  "Source facts are missing, outdated, or not supported by a usable HTTPS source.";
 const title=clean(p?.organization_name,"Organisation",160);
 const score=(state==="review"?50:state==="permission"?35:state==="research"&&factSupported?25:0)+
   (["business","industrial","farm","club","community"].includes(p?.sector)?6:0)+
   (["VIC","NSW"].includes(p?.state)?2:0);
 const where=clean(p?.state,"Location unverified");
 const audience=clean(p?.contact_role,"Business contact not verified");
 // Do not copy internal research notes (e.g. "Research ID NAT-00291 — ...")
 // into anything resembling an email. A public URL + recent date alone does
 // not prove that the attached text is suitable for customer-facing copy.
 const concise=/^The\s[\p{L}]/u.test(fact)&&fact.length>=24&&fact.length<=145&&
   fact.split(/\s+/).length>=5&&fact.split(/\s+/).length<=23&&
   !/(?:Research ID|NAT-|VIC-MFG-|ABN|NMI|kWh|consent|unverified|may|might|could|rebate|grant|http|@|\d{3,})/i.test(fact);
 const opening=factSupported&&concise?
  "Unsent wording idea — CHECK THE SOURCE FIRST: I came across "+title+
  " while looking at Australian businesses. "+fact.replace(/[.]+$/,"")+
  ". Would you be open to a short, free conversation about your energy costs?":null;
 return {id:String(p.id||""),name:title,sector,state:state,label,score,
  address:[where,clean(p?.postcode,"")].filter(Boolean).join(" "),
  why:reason,source_url:publicSource,checked_at:checked,source_type:String(p?.source_type||""),
  business_email_recorded:businessEmail,contact_basis_recorded:basis,contact_suppressed:suppressed,
  contact_publication_url:safeURL(p?.contact_address_source_url),contact_relevance_role:clean(p?.contact_role,"",120),
  next,verified_fact:factSupported?fact:null,contact_role:audience,
  prepared_unsent_intro:opening,
  reported_status:clean(p?.status,"Not recorded"),campaign_id:p?.campaign_id||null,
  // Neither enough evidence nor an email address is legal send-clearance.
  legally_send_cleared:false,score_is_sending_eligibility:false
 };
}
function brief(p){
 const hold=p.contact_suppressed;
 const what=hold?"Preserve the contact restriction":p.state==="review"?"Check lawful contact eligibility for this business":p.state==="permission"?"Check the business contact and legal permission":p.state==="research"?"Verify the business facts and source":"Review researched business";
 const how=hold?[
   "Open the existing record and confirm the actual suppression or decline.",
   "Keep the organisation out of all outreach and campaign preparation.",
   "Record only a genuinely verified change in the original guarded process.",
   "Do not interpret the guidance as permission to reactivate contact."
 ]:[
   "Open the saved public source and confirm the organisation is active, distinct and relevant.",
   "Check the exact claim, source date, business activity and whether the stated energy-use opportunity is a hypothesis.",
   "If considering email, verify the recipient role, lawful consent basis, exact published address source, absence of any no-solicitation notice and current suppression status.",
   "Prepare a relevant unsent first-contact message using only facts checked against the source; do not invent electricity costs, roof details or savings.",
   "Use the original guarded acquisition workflow only after the required eligibility checks. Leave unsendable cases on hold and never activate a campaign from this guide."
 ];
 return {
  id:p.id,who:hold?"System Steward & Compliance, with your review":"Sales & Growth conducts the research; you approve any genuine customer contact",
  what,where:"Existing Find More Customers research record, with the public source and guarded research forms below.",
  when:"Next appropriate research period after urgent customer commitments. No outreach date was inferred.",
  why:p.why,how,
  questions:[
   "What verified business fact makes this organisation a relevant prospect?",
   "What would this business actually value, and what is still only a hypothesis?",
   "Is there case-specific lawful permission for the exact recipient and message, with suppression and unsubscribe checks?"
  ],
  finished:hold?"The restriction remains effective. No outreach is performed.":"The business evidence and exact contact eligibility decision are recorded. A draft is not a sent or replied-to message.",
  sample:hold?null:p.prepared_unsent_intro,
  source_url:p.source_url,source_checked:p.checked_at,
  status_label:p.label,
  linked_id:p.id,
  organisation:p.name,source_type:p.source_type,checked_fact:p.verified_fact,contact_suppressed:p.contact_suppressed,
  contact_research_pending:!p.business_email_recorded&&!p.contact_suppressed,
  review_publication_pending:p.business_email_recorded&&!p.contact_basis_recorded&&!p.contact_suppressed&&!!p.contact_publication_url&&!!p.contact_relevance_role,
  review_contact_source:p.contact_publication_url,
  review_contact_role:p.contact_relevance_role,
  eligible_for_outreach:false,
  expected_owner_action:hold?"Do not contact":p.next
 };
}
export function buildGrowthGuide(workspace,now=new Date()){
 const good=workspace&&Array.isArray(workspace.prospects)&&workspace.prospect_totals&&Array.isArray(workspace.event_metrics);
 if(!good)return {verified:false,metrics:[],prospects:[],briefs:[],warnings:["Prospect records are unavailable. No contacts, campaigns or business results can be assumed."],
  advice:"Research sources must be checked before suggesting any outreach.",outreach_permitted_by_guide:false};
 const totals=workspace.prospect_totals||{},list=workspace.prospects.map(p=>reviewedProspect(p,now)).filter(p=>p.id);
 const rank={review:0,permission:1,research:2,hold:3};
 list.sort((a,b)=>(rank[a.state]??4)-(rank[b.state]??4)||b.score-a.score||a.name.localeCompare(b.name,"en-AU"));
 const exact=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 const metrics=[
  {label:"All researched businesses in CRM",value:exact(totals.total)},
  {label:"Still need an identified contact",value:exact(totals.research_no_contact)},
  {label:"Contact recorded — permission review needed",value:exact(totals.contact_needs_review)},
  {label:"Contact basis recorded — NOT independently cleared",value:exact(totals.basis_recorded)},
  {label:"Suppressed or disqualified",value:exact(totals.restricted)},
  {label:"Legally send-cleared prospects",value:null}
 ];
 const warnings=[
  "This screen does not legally certify any email as send-ready, even when a contact basis is recorded. Each case must pass the existing sending and suppression checks.",
  "The current list shows at most 200 recently updated research records. Counts and candidates may not represent the full national prospect master.",
  "The ChatGPT Library national research master is not independently synchronized by this guide. Use the existing evidence-matched research import before treating those organisations as CRM prospects.",
  "No verified phone-number field is returned for research prospects here, so this screen cannot produce a genuine phone-first queue."
 ];
 const total=Number(totals.total);
 if(Number.isFinite(total)&&total>list.length)warnings.push("Some researched businesses are outside the displayed 200-record window.");
 const emailOnFile=Number(totals.with_business_email);
 if(Number.isFinite(emailOnFile)&&emailOnFile>0)warnings.push("A recorded business email is not legal permission or proof that the business wants solar quotes.");
 const campaign=Array.isArray(workspace.campaigns)?workspace.campaigns:[];
 if(campaign.some(c=>c.status==="active"))warnings.push("An active campaign is recorded. The separate Production Worker switch and any actual sending must be independently verified.");
 const sends=workspace.event_metrics.filter(e=>e.event_type==="message_sent"&&e.evidence_class==="provider_confirmed")
  .reduce((sum,e)=>sum+(Number.isFinite(Number(e.total))?Number(e.total):0),0);
 const reports=workspace.event_metrics.filter(e=>e.event_type==="reply_received"&&e.evidence_class==="customer_confirmed")
  .reduce((sum,e)=>sum+(Number.isFinite(Number(e.total))?Number(e.total):0),0);
 return {verified:true,metrics,prospects:list,briefs:list.map(brief),
  warnings,source_count:list.length,reported_provider_sends_30d:sends,reported_customer_replies_30d:reports,
  eligible_for_review:list.filter(x=>x.state==="review").length,
  research_needing_source:list.filter(x=>x.state==="research").length,
  research_needing_permission:list.filter(x=>x.state==="permission").length,
  advice:"Start with genuine source-backed businesses awaiting a specific legal contact review. Prioritise relevant small-to-medium operators, including bakeries, workshops and manufacturers; then expand only from verified evidence.",
  outreach_permitted_by_guide:false,
  action_guide:{
   who:"Sales & Growth and Knowledge & Research prepare the facts; you approve legal outreach.",
   what:"Review the next genuinely relevant source-backed business, not simply the largest research count.",
   where:"Find More Customers → researched organisations and original guarded records.",
   when:"During the next planned sales and research period, after customer deadlines.",
   why:"Research improves the customer pipeline only when the organisation is relevant, genuinely eligible and supported by evidence.",
   how:["Select an organisation and open its source.","Verify what the business does, where it operates and why energy costs may be relevant.","Check the specific contact details, lawful contact basis and all suppression restrictions.","Use the saved research to prepare a relevant unsent message for review.","Record an actual response or booking only when the source proves it."],
   finished:"A source-backed business is genuinely qualified for the correct lawful channel, or its hold reason is recorded. No sends are inferred."
  }
 };
}
