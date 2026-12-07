// Shared owner-only research/knowledge bridge for existing EWM production workspaces.
// A dated summary is not live Library sync, legal permission, current fact-check or published media.
const root=document.querySelector("[data-research-pulse]");
const el=(tag,value,cls)=>{
 const x=document.createElement(tag);
 if(value!==undefined&&value!==null)x.textContent=String(value);
 if(cls)x.className=cls;
 return x;
};
const checkedNum=n=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString("en-AU"):"Not independently established";
const path="/api/crm/research-pulse";
function makeLink(text,href){
 const a=el("a",text,"research-pulse-link");
 a.href=href;return a;
}
function copyBrief(topic,mode,data){
 const purpose=mode==="marketing"?"Social Media & Creative: draft an educational idea and its exact proposed artwork, not a ready-to-publish claim":
 mode==="agents"?"Website & AI Search Visibility: research a useful plain-English page or FAQ improvement, not an asserted SEO result":
 "Sales & Growth: perform source verification and prepare a relevant unsent customer research note";
 return [
  "ENERGY WITH MARK — OWNER-ONLY RESEARCH HANDOFF",
  purpose,
  "Property/use case: "+topic.name,
  "Research question: "+topic.research_task,
  "Educational angle: "+topic.content_task,
  "Latest national research status: Run"+data.run+" snapshot "+data.snapshot_date+"; "+checkedNum(data.counts.curated_first_party_email_research_rows)+" curated contact research rows held, "+checkedNum(data.counts.send_cleared)+" contact sends cleared.",
  "Historical V5 Knowledge Hub search term: "+topic.search+"; 900 original research questions are not current facts.",
  "Checks required: identify a dated original source, verify changing Australian solar/battery/tariff/rebate information, distinguish customer facts from unverified hypotheses, and note exact caveats.",
  "Do not claim a specific business has a bill amount, PV roof, buyer intent or savings without its genuine evidence.",
  "Do not import contact data, send an email, activate a campaign, publish a post or edit the website merely from this brief.",
  "Output: a researched, source-linked draft for the existing owner approval workflow, with an explicit 'not executed' status."
 ].join("\n");
}
function render(data){
 root.replaceChildren();
 const heading=el("div",null,"research-pulse-title");
 heading.append(el("h2","Research & Knowledge Hub — connected guidance"),
  el("p","This workspace now uses one private source register for the latest research snapshot and the historical knowledge index. The Library master itself is not yet automatically synchronised.","research-pulse-note"));
 root.append(heading);
 const summary=el("div",null,"research-pulse-grid");
 for(const [name,value,subtitle] of [
  ["National research source rows",data.counts.retained_source_rows,"Not distinct legal organisations"],
  ["Source–URL evidence pairs",data.counts.source_url_evidence_pairs,"Not independently checked again by this page"],
  ["Curated contact research on hold",data.counts.contact_holds,"No sending authorisation"],
  ["Legally send-cleared",data.counts.send_cleared,"From Run"+data.run+" only"]
 ]){
  const card=el("div",null,"research-pulse-metric");
  card.append(el("strong",checkedNum(value)),el("span",name),el("small",subtitle));
  summary.append(card);
 }
 root.append(summary);
 const status=el("p",null,"research-pulse-warning");
 status.textContent="Source: Run"+data.run+" in "+data.library_folder+" · "+data.snapshot_date+
  ". Dated snapshot, NOT a live CRM-to-Library sync. Distinct verified legal organisations: "+
  checkedNum(data.counts.verified_distinct_legal_organisations)+". No prospect contact record, suppression setting, email approval or asset was transferred.";
 root.append(status);
 const sync=data.crm_research_sync;
 const report=el("div",null,"research-pulse-guide");
 report.append(el("h3","National research — checked CRM synchronisation"));
 report.append(el("p",
  "Run"+data.run+" contains "+checkedNum(data.counts.evidence_matched_import_candidates)+" evidence-matched research-only candidates; "+
  checkedNum(data.counts.research_rows_held_by_source_screen)+" source/alias holds. None is automatically contact-ready.","research-pulse-note"));
 if(sync?.verified){
  report.append(el("p",
   checkedNum(sync.distinct_national_source_ids)+" distinct national research IDs currently recorded in the production CRM; "+
   checkedNum(sync.research_rows)+" source-tagged rows. Older runs may be included, so this does not certify a complete Run108 import.","research-pulse-note"));
  if(sync.unexpected_email_rows>0)report.append(el("p",
   "Important: "+sync.unexpected_email_rows+" national-tagged CRM rows contain an email and require case-specific suppression and permission review.","research-pulse-warning"));
 }else report.append(el("p","The live production CRM import count could not be verified. No completion is assumed.","research-pulse-warning"));
 report.append(makeLink("Open original protected national import","/crm/acquisition/#national-import"));
 report.append(el("p",
  "The existing owner import uses the national master and source-evidence CSV, matches exact business identifiers, imports research facts without contact permission, and checks each batch for duplicates. This screen is a report and does not run that import.","research-pulse-note"));
 root.append(report);
 const body=el("div",null,"research-pulse-guide");
 const mode=root.dataset.researchPulse;
 const title=mode==="marketing"?"Turn research into accurate, varied content ideas":
  mode==="agents"?"Give the Website & AI Search agent verified source questions":
  mode==="knowledge"?"Search historical questions, then verify current answers":
  "Prepare source-backed customer research before outreach";
 body.append(el("h3",title));
 body.append(el("p",mode==="marketing"?
   "Use real Australian property types and objections; every exact post and asset still needs source checks and approval. Studio media packs are references only; they are not uploaded or published by this step.":
   mode==="agents"?"The Website & AI Search agent can use these topics to plan useful FAQs, technical checks and better property-specific 60-second check pathways. Visibility improvements require measured search data and an actual production release.":
   mode==="knowledge"?"Use the 900 historical V5 knowledge questions as research prompts, not fresh customer advice. Recheck the original authoritative sources before publication.":
   "Use the existing matched national master and evidence CSV only when sources are current, identities distinct and contact restrictions respected. No research-only business is cleared to email here.","research-pulse-note"));
 const items=el("div",null,"research-pulse-topics");
 for(const topic of (data.business_use_cases||[])){
  const block=el("div",null,"research-pulse-topic");
  block.append(el("strong",topic.name),el("p",topic.research_task,"research-pulse-note"),el("p",topic.content_task,"research-pulse-note"));
  const links=el("div",null,"research-pulse-actions");
  links.append(makeLink("Find related Knowledge Hub questions","/crm/library/?q="+encodeURIComponent(topic.search)));
  const copy=el("button","Copy verified-source work brief","research-pulse-link");
  copy.type="button";
  copy.addEventListener("click",async()=>{
   try{
    await navigator.clipboard.writeText(copyBrief(topic,mode,data));
    copy.textContent="Research handoff brief copied";
   }catch{copy.textContent="Copy unavailable — use this guidance above";}
  });
  links.append(copy);block.append(links);items.append(block);
 }
 body.append(items);
 const footer=el("div",null,"research-pulse-actions");
 footer.append(makeLink("Open Knowledge & Media Library","/crm/library/"),
   makeLink("Open Find More Customers","/crm/acquisition/"),
   makeLink("Open Marketing review","/crm/social/"));
 body.append(footer);
 root.append(body);
 const lines=el("p",null,"research-pulse-note");
 lines.textContent="Original source files: "+data.source_files.master+" and "+data.source_files.evidence+
  ". The current guarded matching/import step does not carry contacts, permission or campaign authority. "+
  String(data.knowledge.historical_items)+" historical knowledge prompts; "+
  String(data.studio.referenced_source_packs)+" known media reference packs. Nothing here proves an hourly task ran or a provider published content.";
 root.append(lines);
}
async function load(){
 if(!root)return;
 root.replaceChildren(el("p","Checking the private research and knowledge register…","research-pulse-note"));
 try{
  const r=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(r.status===401)throw Error("Owner sign-in required.");
  if(r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))throw Error("Owner-only research record could not be verified.");
  const data=await r.json();
  if(!r.ok||data.source!=="dated_ChatGPT_Library_metadata_snapshot_not_live_sync"||!data.counts)throw Error(data.error||"Verified snapshot unavailable.");
  render(data);
 }catch(e){
  root.replaceChildren(el("p","Research/Knowledge connection unavailable. Counts cannot be verified, and no prospect is contact-ready from this screen.","research-pulse-warning"));
  if(e instanceof Error)root.append(el("p",e.message,"research-pulse-note"));
  root.append(makeLink("Open the original Knowledge Hub","/crm/library/"));
 }
}
void load();
