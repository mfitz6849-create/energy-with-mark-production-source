// Live, owner-only research triage. No source-by-source owner approval
// for ordinary prospecting; no permission inference, sending or CRM writes.
const root=document.getElementById("prospect-screening");
if(root){
 const el=id=>document.getElementById(id);
 const make=(tag,content,className)=>{const node=document.createElement(tag);if(content!==undefined)node.textContent=String(content);if(className)node.className=className;return node;};
 const num=n=>Number.isFinite(Number(n))?Number(n).toLocaleString("en-AU"):"Not available";
 const metric=(name,value,description)=>{
  const card=make("div",undefined,"prospect-screen-metric");
  card.append(make("strong",num(value)),make("span",name),make("small",description));
  return card;
 };
 const toCard=(p)=>{
  const node=make("article",undefined,"prospect-screen-item");
  node.append(make("h3",p.organization_name||"Business"),make("p",[p.sector,p.state].filter(Boolean).join(" · "),"prospect-screen-meta"));
  const names={
   research:"Research in progress — no owner action",
   contact_evidence:"Contact found — source and permission checks still needed",
   specific_contact_review:"Contact evidence recorded — check the exact message before any email",
   refresh_source:"Research team to refresh this source",
   hold:"Do not contact"
  };
  const label=make("strong",names[p.status]||"Research in progress","prospect-screen-stage");
  node.append(label,make("p",p.note||"Research record","prospect-screen-note"));
  const links=make("div",undefined,"prospect-screen-actions");
  if(p.source_url){
   const link=make("a","See original business website","prospect-screen-link");
   link.href=p.source_url;link.target="_blank";link.rel="noopener noreferrer";
   links.append(link);
  }
  if(p.status==="specific_contact_review"){
   const button=make("button","Open contact review","prospect-screen-open");
   button.type="button";button.addEventListener("click",()=>{
    document.dispatchEvent(new CustomEvent("ewm:prospect-triage-open",{detail:{
     organization_name:p.organization_name,stage:p.status==="specific_contact_review"?"basis_recorded":"contact_review"
    }}));
   });links.append(button);
  }
  node.append(links);return node;
 };
 let current=0;
 async function load(){
  const seq=++current;
  el("prospect-screen-refresh").disabled=true;
  el("prospect-screen-status").textContent="Checking current business records…";
  try{
   const res=await fetch("/api/crm/prospect-screening",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(res.redirected||!(res.headers.get("content-type")||"").includes("application/json"))throw Error("Please sign in through Today and try again.");
   const data=await res.json().catch(()=>({}));
   if(!res.ok||data.ok!==true||data.view!=="automatic_research_triage"||data.legal_send_clearance_verified!==false||!Array.isArray(data.items))throw Error(data.error||"The saved business records could not be checked.");
   if(seq!==current)return;
   const {total,held,with_email,research_only,basis_recorded,needs_source_refresh}=data.counts;
   el("prospect-screen-metrics").replaceChildren(
    metric("Researched businesses",total,"Saved in the live business system"),
    metric("Need contact discovery",research_only,"For the research team, not for you"),
    metric("Business emails recorded",with_email,"Not automatically permission to send"),
    metric("On hold",held,"Do not contact")
   );
   const review=data.items.filter(p=>p.status==="specific_contact_review").slice(0,8);
   const opportunities=data.items.filter(p=>p.status==="research"||p.status==="contact_evidence").slice(0,8);
   const needsResearch=data.items.filter(p=>p.status==="refresh_source").slice(0,5);
   el("prospect-screen-review-list").replaceChildren(...review.map(toCard));
   if(!review.length)el("prospect-screen-review-list").append(make("p","No owner decisions are currently shown. The research team can continue without you checking ordinary facts."));
   el("prospect-screen-research-list").replaceChildren(...opportunities.map(toCard));
   if(!opportunities.length)el("prospect-screen-research-list").append(make("p","No new research examples appear in this selection."));
   el("prospect-screen-refresh-list").replaceChildren(...needsResearch.map(toCard));
   el("prospect-screen-need-refresh").hidden=needsResearch.length===0;
   el("prospect-screen-status").textContent=
    "Screened "+num(total)+" saved businesses. "+num(basis_recorded)+" have a contact basis recorded (not independently cleared to send). "+
    num(needs_source_refresh)+" have older or missing source dates. No messages were sent.";
   el("prospect-screen-guidance").textContent=
    "You do not need to approve ordinary business facts for prospecting. The research queue and contact-source checks are separate. A marketing message is only considered when the exact recipient, consent basis, suppression rules and email content pass their own checks.";
   document.dispatchEvent(new CustomEvent("ewm:research-triage-loaded",{detail:{counts:data.counts}}));
  }catch(e){
   el("prospect-screen-status").textContent=e instanceof Error?e.message:"Research records unavailable.";
   el("prospect-screen-metrics").replaceChildren();
   el("prospect-screen-review-list").replaceChildren(make("p","No contact eligibility has been established."));
  }finally{if(seq===current)el("prospect-screen-refresh").disabled=false;}
 }
 el("prospect-screen-refresh").addEventListener("click",load);
 for(const name of ["ewm:national-research-imported","ewm:research-contact-reviewed","ewm:contact-basis-reviewed"])
  document.addEventListener(name,load);
 load();
}