// One-system view of recovered research tasks. This display never edits
// contacts, sends mail, approves campaigns or repeats source research.
const root=document.getElementById("original-research-recovery");
const counts=document.getElementById("original-research-counts");
const progress=document.getElementById("original-research-progress");
const focus=document.getElementById("original-research-focus");
const stage=document.getElementById("original-research-stage");
const list=document.getElementById("original-research-next");
const refresh=document.getElementById("original-research-refresh");
const status=document.getElementById("original-research-status");
const n=v=>Number(v||0).toLocaleString("en-AU");
const label={
 identity_review:"Potential duplicate organisations",
 contact_source_and_permission_review:"Email found — evidence and permission review",
 business_contact_discovery:"Contact details needed",
 source_evidence_refresh:"Original source needs review",
 existing_restriction:"Restricted — do not contact"
};
const action={
 compare_existing_organisation_and_do_not_duplicate:"Compare to the existing CRM organisation. Do not make another contact.",
 confirm_saved_contact_source_and_legal_basis:"Use saved research to verify the address, recipient role and applicable consent basis.",
 identify_role_appropriate_business_contact_from_original_source:"Find an appropriate business contact from the recorded source. Keep the original research.",
 review_original_source_before_contact_enrichment:"Revisit only the original source evidence that is no longer current.",
 preserve_contact_restriction:"Keep this record excluded from outreach."
};
const add=(parent,tag,text)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;};
async function get(stageName){
 const u=new URL("/api/crm/acquisition-workspace",location.origin);
 u.searchParams.set("view","archive_triage");
 if(stageName)u.searchParams.set("stage",stageName);
 u.searchParams.set("limit","8");
 const r=await fetch(u,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(r.redirected||!r.ok||!(r.headers.get("content-type")||"").includes("application/json"))
  throw Error("Owner CRM source not available.");
 const d=await r.json();
 if(!d.ok||!d.evidence_preserved||d.send_ready_created!==0)throw Error(d.error||"Archive classification not verified.");
 return d;
}
async function getProgress(){
 const u=new URL("/api/crm/acquisition-workspace",location.origin);
 u.searchParams.set("view","archive_recovery_progress");
 u.searchParams.set("limit","8");
 const r=await fetch(u,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(r.redirected||!r.ok||!(r.headers.get("content-type")||"").includes("application/json"))
  throw Error("Original recovery progress unavailable.");
 const d=await r.json();
 if(!d.ok||!d.contact?.no_email_sends||!d.discovery?.priorities_are_research_only)
  throw Error(d.error||"Recovery progress could not be verified.");
 return d;
}
function renderProgress(d){
 if(!progress||!focus)return;
 const c=d.contact,discovery=d.discovery;
 progress.replaceChildren();
 add(progress,"p","Existing-email records checked: "+n(c.source_reviews)+" of 76 · "+
  n(c.source_matches)+" source-page matches · "+
  n(c.source_evidence_saved)+" original contact-source references saved.");
 add(progress,"p","Contact discovery: "+n(discovery.prioritized)+" records prioritised · "+
  n(discovery.actionable_contact_discovery_remaining)+" still need a contact · "+
  n(discovery.previously_missing_contacts_now_recorded)+" new research-only contacts recorded.");
 add(progress,"p","Remaining contact discovery by priority: high "+
  n(discovery.priority_pending_by_tier?.high)+" · medium "+
  n(discovery.priority_pending_by_tier?.medium)+" · lower "+
  n(discovery.priority_pending_by_tier?.lower)+".");
 focus.replaceChildren();
 for(const p of (discovery.priority_records||[]).slice(0,6)){
  const li=document.createElement("li");
  add(li,"strong",p.organization_name||"Existing research");
  add(li,"span"," · "+(p.state||"Australia")+" · priority "+n(p.score));
  const why=Array.isArray(p.reasons)?p.reasons.filter(x=>!/^Caution:/.test(x)).slice(0,2):[];
  add(li,"p",why.length?"Saved evidence: "+why.join("; "):"Review saved business research.");
  if(/^https:\/\/[^\s<>]+$/.test(String(p.source_url||""))){
   const link=add(li,"a","Open original source");
   link.href=p.source_url;link.target="_blank";link.rel="noopener noreferrer";
  }
  focus.append(li);
 }
 if(!focus.childElementCount)add(focus,"li","No uncontacted priority records remain in the current queue.");
}
async function update(){
 if(!root)return;
 refresh.disabled=true;
 status.textContent="Checking saved original research and its next actions…";
 try{
  const [summary,recovery]=await Promise.all([get(),getProgress()]);
  const stageName=stage.value;
  const view=stageName?await get(stageName):summary;
  counts.replaceChildren();
  add(counts,"strong",n(summary.classified)+" classified of "+n(summary.unassigned_total)+" unassigned research records");
  add(counts,"p",n(summary.not_yet_classified)+" still unclassified");
  const g=document.createElement("ul");
  for(const [k,v] of Object.entries(summary.by_stage||{}))add(g,"li",(label[k]||k)+": "+n(v));
  counts.append(g);
  renderProgress(recovery);
  list.replaceChildren();
  for(const p of view.items||[]){
   const box=document.createElement("li");
   add(box,"strong",p.organization_name||"Research record");
   add(box,"span"," · "+(p.state||"Australia")+(p.sector?" · "+p.sector:""));
   add(box,"p",action[p.next_action]||"Continue research from the original saved source.");
   list.append(box);
  }
  if(!list.childElementCount&&stageName)add(list,"li","No saved records in this category.");
  status.textContent="Original research retained. These are research jobs, not approved email recipients.";
 }catch(e){status.textContent=e instanceof Error?e.message:"Classification not available.";
  counts.replaceChildren();list.replaceChildren();progress?.replaceChildren();focus?.replaceChildren();}
 finally{refresh.disabled=false;}
}
refresh?.addEventListener("click",()=>void update());
stage?.addEventListener("change",()=>void update());
if(root)void update();
