import {buildGrowthGuide} from "./owner-growth-policy.mjs?v=20261207-source-opening1";
const $=id=>document.getElementById(id);
const panel=$("growth-owner-guide"),status=$("growth-owner-status"),warnings=$("growth-owner-warnings");
const metrics=$("growth-owner-metrics"),list=$("growth-owner-list"),brief=$("growth-owner-brief");
const overview=$("growth-owner-overview");
const advanced=$("growth-advanced-tools");
let current=null,selected=null,round=0;
const make=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined&&value!==null)n.textContent=String(value);if(cls)n.className=cls;return n;};
// Detailed figures and compliance notes remain available, but no longer
// crowd the first decision the owner needs to make.
if(panel&&warnings&&metrics){
 const stats=make("details",null,"growth-review-details");
 stats.append(make("summary","Show detailed research figures"));
 metrics.parentNode.insertBefore(stats,metrics);stats.append(metrics);
 const notes=make("details",null,"growth-review-details");
 notes.append(make("summary","Show research notes and limits"));
 warnings.parentNode.insertBefore(notes,warnings);notes.append(warnings);
}
const integer=n=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString("en-AU"):"Not verified";
const showDetailed=(id)=>{
 advanced.open=true;
 const target=[...document.querySelectorAll("[data-prospect-id]")].find(x=>x.dataset.prospectId===id);
 (target||document.getElementById("acq-queue-record-"+id)||document.getElementById("acq-full-queue")||advanced).scrollIntoView({behavior:"smooth",block:"start"});
};
const linkSource=url=>{if(!url)return null;const a=make("a","View the original public source","growth-owner-button");a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;};
const contactSection=$("growth-contact-research"),contactForm=$("growth-contact-research-form"),contactStatus=$("growth-contact-status");
const todayMelbourne=()=>{
 const parts=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",day:"2-digit",month:"2-digit",year:"numeric"}).formatToParts(new Date());
 const date=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return date.year+"-"+date.month+"-"+date.day;
};
function prepareContactResearch(item){
 if(!contactSection||!contactForm)return;
 contactForm.reset();
 contactSection.hidden=true;
 if(!item.contact_research_pending)return;
 $("growth-contact-prospect-id").value=item.linked_id;
 $("growth-contact-org").textContent="Research-only contact review for "+item.organisation;
 contactForm.elements.namedItem("source_checked_on").value=todayMelbourne();
 contactStatus.textContent="Not saved. Check the real original business page first; research is not marketing consent.";
}

function itemBrief(item){
 prepareContactResearch(item);
 selected=item;
 document.dispatchEvent(new CustomEvent("ewm:prospect-selected",{detail:{
  id:item.id,organisation:item.organisation,review_pending:item.review_publication_pending,
  contact_source:item.review_contact_source,contact_role:item.review_contact_role,
  source_url:item.source_url,organization_name:item.organisation,source_type:item.source_type,
  verified_facts:item.checked_fact,contact_suppressed:item.contact_suppressed
 }}));
 brief.replaceChildren();
 const heading=make("div");
 heading.append(make("h3",item.what),make("p",item.status_label,"growth-owner-note"));
 brief.append(heading);
 const facts=make("dl",null,"growth-owner-facts");
 const rows=[["Who",item.who],["What",item.what],["Where",item.where],["When",item.when],["Why",item.why]];
 for(const [key,value] of rows){
  const line=make("div");line.append(make("dt",key),make("dd",value));facts.append(line);
 }
 brief.append(facts);
 brief.append(make("h4","How — the exact steps"));
 const steps=make("ol",null,"growth-owner-steps");
 for(const s of item.how)steps.append(make("li",s));
 brief.append(steps);
 brief.append(make("h4","Questions to check"));
 const questions=make("ul",null,"growth-owner-steps");
 for(const s of item.questions)questions.append(make("li",s));
 brief.append(questions);
 const finish=make("div",null,"growth-owner-finish");
 finish.append(make("strong","How you will know this is finished"),make("p",item.finished));
 brief.append(finish);
 if(item.sample){
  const sample=make("section",null,"growth-owner-sample");
  sample.append(make("h4","Optional opening idea — NOT cleared to send"),make("p",item.sample),
   make("p","Check the factual basis, recipient and legal permission before preparing any actual message. This is not a ready-to-send email.","growth-owner-note"));
  brief.append(sample);
 }
 const buttons=make("div",null,"growth-owner-buttons");
 const open=make("button","Open the original research record","growth-owner-button primary");
 open.type="button";open.addEventListener("click",()=>showDetailed(item.linked_id));buttons.append(open);
 const source=linkSource(item.source_url);if(source)buttons.append(source);
 if(item.contact_research_pending){
  const contact=make("button","Record checked public contact — research only","growth-owner-button");
  contact.type="button";
  contact.addEventListener("click",()=>{
   if(!contactSection)return;
   contactSection.hidden=false;
   contactSection.scrollIntoView({behavior:"smooth",block:"start"});
   const first=contactForm?.elements.namedItem("contact_email");
   first?.focus({preventScroll:true});
  });
  buttons.append(contact);
 }
 if(item.review_publication_pending){
  const review=make("button","Review case-specific contact permission — no send","growth-owner-button");
  review.type="button";
  review.addEventListener("click",()=>{
   const section=$("growth-legal-review");
   if(section&&!section.hidden)section.scrollIntoView({behavior:"smooth",block:"start"});
  });
  buttons.append(review);
 }
 if(!item.contact_suppressed&&item.source_type!=="customer_reengagement"&&item.source_url){
  const why=make("button","Check a personal reason for this business","growth-owner-button");
  why.type="button";
  why.addEventListener("click",()=>{
   const section=$("growth-recipient-why");
   if(section&&!section.hidden)section.scrollIntoView({behavior:"smooth",block:"start"});
  });
  buttons.append(why);
 }
 const copy=make("button","Copy this complete research brief","growth-owner-button");
 copy.type="button";copy.addEventListener("click",async()=>{
  const content=[
   "Organisation research brief: "+item.what,
   ...rows.map(([key,value])=>key+": "+value),
   "How:",...item.how.map((s,i)=>(i+1)+". "+s),
   "Questions:",...item.questions.map((s,i)=>(i+1)+". "+s),
   "Finished when: "+item.finished,
   "Legal clearance: NOT ESTABLISHED by this advice.",
   item.sample?"Unsent wording idea: "+item.sample:"No sample wording due to contact restriction."
  ].join("\n");
  try{await navigator.clipboard.writeText(content);copy.textContent="Research brief copied";}
  catch{copy.textContent="Copy unavailable — use the brief above";}
 });
 buttons.append(copy);brief.append(buttons);
 brief.hidden=false;brief.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function display(view){
 current=view;
 warnings.replaceChildren();metrics.replaceChildren();list.replaceChildren();brief.hidden=true;selected=null;
 if(contactSection)contactSection.hidden=true;
 for(const note of view.warnings)warnings.append(make("p",note,"growth-owner-alert"));
 for(const item of view.metrics){
  const box=make("div",null,"growth-owner-metric");
  box.append(make("strong",integer(item.value)),make("span",item.label));
  metrics.append(box);
 }
 overview.textContent=view.verified?
  integer(view.source_count)+" recent business research records visible. Contacts ready to email have not been independently verified. Choose a business below to check its facts and next step.":
  "Saved research could not be checked. No messages can be prepared from this screen until the records load.";
 if(!view.verified)return;
 const guide=make("div",null,"growth-owner-overview");
 guide.append(make("strong","Business Manager recommendation"),make("p",view.advice));
 list.append(guide);
 const entries=view.briefs.slice(0,8);
 if(!entries.length)list.append(make("p","No researched organisations appeared in the latest source window. That is not proof the full national research library is empty.","growth-owner-note"));
 for(const item of entries){
  const row=make("button",null,"growth-owner-item");
  row.type="button";
  row.append(make("strong",item.what),make("span",item.status_label+" · "+item.why));
  row.addEventListener("click",()=>itemBrief(item));
  list.append(row);
 }
 if(view.briefs.length>8){
  const more=make("details",null,"growth-owner-more");
  more.append(make("summary","Show all "+view.briefs.length+" visible research records"));
  for(const item of view.briefs.slice(8)){
   const row=make("button",item.what+" — "+item.status_label,"growth-owner-item");
   row.type="button";row.addEventListener("click",()=>itemBrief(item));more.append(row);
  }
  list.append(more);
 }
}
async function load(){
 if(!panel)return;
 const thisRound=++round;status.textContent="Checking the latest saved business research…";
 $("growth-owner-refresh").disabled=true;
 try{
  const response=await fetch("/api/crm/acquisition-workspace",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(response.status===401)throw Error("Your owner sign-in is required.");
  if(response.redirected||!(response.headers.get("content-type")||"").toLowerCase().includes("application/json"))throw Error("This research source could not be verified.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||"The current research source is unavailable.");
  if(thisRound!==round)return;
  display(buildGrowthGuide(data));
  status.textContent="Checked the saved CRM research. No emails, customer records, campaigns or contacts were changed by this screen.";
 }catch(error){
  if(thisRound!==round)return;
  display(buildGrowthGuide(null));
  status.textContent="The research source could not be verified.";
  warnings.append(make("p",error instanceof Error?error.message:"Research unavailable","growth-owner-alert"));
  if(error instanceof Error&&/sign-in/i.test(error.message)){
   const a=make("a","Sign in to your owner workspace","growth-owner-button");
   a.href="/api/crm/owner-session?return=%2Fcrm%2F";
   warnings.append(a);
  }
 }finally{if(thisRound===round)$("growth-owner-refresh").disabled=false;}
}
const contactCancel=$("growth-contact-cancel");
contactCancel?.addEventListener("click",()=>{contactForm?.reset();if(contactSection)contactSection.hidden=true;});
contactForm?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!selected?.contact_research_pending)return;
 const fd=new FormData(contactForm);
 const button=contactForm.querySelector('button[type="submit"]');
 button.disabled=true;
 contactStatus.textContent="Checking the source and saving research only…";
 try{
  const body={
   prospect_id:String(fd.get("prospect_id")||""),
   contact_email:String(fd.get("contact_email")||""),
   contact_role:String(fd.get("contact_role")||""),
   address_source_url:String(fd.get("address_source_url")||""),
   publication_evidence:String(fd.get("publication_evidence")||""),
   source_checked_on:String(fd.get("source_checked_on")||""),
   reviewed_publication:fd.get("reviewed_publication")==="on",
   no_solicitation_notice:fd.get("no_solicitation_notice")==="on"?false:true,
   understand_not_permission:fd.get("understand_not_permission")==="on"
  };
  const res=await fetch("/api/crm/acquisition-contact-review",{
   method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{"content-type":"application/json",accept:"application/json"},
   body:JSON.stringify(body)
  });
  if(res.redirected||!(res.headers.get("content-type")||"").includes("application/json"))throw Error("Owner sign-in or CRM verification is required.");
  const data=await res.json().catch(()=>({}));
  if(!res.ok||data.ok!==true)throw Error(data.error||"The business research could not be saved.");
  if(data.marketing_permission!=="not_established"||data.email_sent!==false||data.campaign_created!==false)throw Error("The CRM did not confirm research-only status. Check the original record.");
  contactStatus.textContent="Saved as research only. No message sent, no campaign created, and permission remains unverified. The original business list is refreshing.";
  contactSection.hidden=true;
  document.dispatchEvent(new CustomEvent("ewm:research-contact-reviewed"));
 }catch(error){contactStatus.textContent=error instanceof Error?error.message:"Contact evidence not saved. No message sent.";}
 finally{button.disabled=false;}
});
document.addEventListener("ewm:acquisition-queue-select",event=>{const p=event.detail?.prospect;if(!p||typeof p.id!=="string")return;const view=buildGrowthGuide({prospects:[p],prospect_totals:{total:1},event_metrics:[]});if(view.verified&&view.briefs[0])itemBrief(view.briefs[0]);});
$("growth-owner-refresh")?.addEventListener("click",()=>void load());
function showImportTarget(){
 if(!["#national-import","#research-csv-import"].includes(location.hash))return;
 if(advanced)advanced.open=true;
 const element=document.querySelector(location.hash);
 element?.scrollIntoView({behavior:"smooth",block:"center"});
}
window.addEventListener("hashchange",showImportTarget);
document.addEventListener("ewm:acquisition-loaded",()=>{showImportTarget();if(panel)void load();});
showImportTarget();
if(panel)void load();
