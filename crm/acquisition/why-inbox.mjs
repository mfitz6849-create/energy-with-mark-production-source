// Safe preview of source-backed research suggestions shipped with the existing business system.
// This is not a live model, a contact list or permission to send.
const root=document.getElementById("acq-why-inbox");
const list=document.getElementById("acq-why-inbox-list");
const status=document.getElementById("acq-why-inbox-status");
const refresh=document.getElementById("acq-why-inbox-refresh");
const summary=document.getElementById("acq-why-inbox-summary");
const el=(tag,content,cls)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=String(content);if(cls)n.className=cls;return n;};
let busy=false;
async function read(){
 if(!root||busy)return;
 busy=true;refresh.disabled=true;
 status.textContent="Checking saved CRM businesses against researched source suggestions…";
 try{
  const response=await fetch("/api/crm/acquisition-why-candidates",{
   credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(response.status===401)throw Error("Sign in through My Business Today first.");
  if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
   throw Error("The protected CRM research view could not be verified.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true||data.automatic_transfer_from_chatgpt_library!==false||
     data.automatic_research_model_active!==false||!Array.isArray(data.items))
   throw Error(data.error||"Research suggestions could not be checked.");
  list.replaceChildren();
  summary.textContent=data.proposal_count+" source-based ideas · "+data.available_to_review+
   " matched to saved CRM businesses · "+data.needs_import+" await the original research import · "+
   data.held_or_conflicting+" held or need identity review · "+data.already_reviewed+" already recorded as checked facts. These are suggestions, not approved contacts.";
  for(const p of data.items){
   const card=el("article",undefined,"acq-why-inbox-item");
   card.append(el("strong",p.organization_name),el("p",p.suggested_fact,"acq-why-observation"));
   const explanation=p.state==="already_recorded"?"This exact fact is already recorded as owner-checked research; not contact permission":
    p.state==="ready_for_source_review"?
    "Research suggestion — check the original source before saving":
    p.state==="not_imported"?"The original organisation is not yet in the live CRM":
    p.state==="held"?"Held — no contact, preserve restriction":
    "Identity or original source does not match — review required";
   card.append(el("p",explanation,"acq-why-note"));
   const actions=el("div",undefined,"acq-why-actions");
   const original=el("a","Check original source");
   original.href=p.source_url;original.target="_blank";original.rel="noopener noreferrer";
   actions.append(original);
   if(p.state==="ready_for_source_review"&&p.prospect_id&&p.owner_checked===false){
    const use=el("button","Review this suggested reason");
    use.type="button";
    use.addEventListener("click",()=>{
     document.dispatchEvent(new CustomEvent("ewm:why-proposal-selected",{detail:{
      prospect:{id:p.prospect_id,organization_name:p.organization_name,
       source_url:p.source_url,source_type:p.source_type,contact_suppressed:0,
       verified_facts:""},
      suggested_fact:p.suggested_fact,source_checked_on:p.source_checked_on
     }}));
     document.getElementById("growth-recipient-why")?.scrollIntoView({behavior:"smooth",block:"start"});
    });
    actions.append(use);
   }else if(p.state==="not_imported"){
    const go=el("a","Open research import");go.href="#national-staged-import";actions.append(go);
   }
   card.append(actions);list.append(card);
  }
  if(!data.items.length)list.append(el("p","No research suggestions are available."));
  status.textContent="Suggestions loaded from the current research package and matched to the live database. No data was changed.";
 }catch(error){
  summary.textContent="Research suggestions not verified.";
  list.replaceChildren();status.textContent=error instanceof Error?error.message:"The source suggestions are unavailable.";
 }finally{busy=false;refresh.disabled=false;}
}
refresh?.addEventListener("click",()=>void read());
for(const event of ["ewm:national-research-imported","ewm:recipient-why-saved"])
 document.addEventListener(event,()=>void read());
if(root)void read();
