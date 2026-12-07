// Paged, read-only owner review of every matching business actually saved in the ONE production CRM.
// A stage filter is NOT a legal marketing eligibility or sending queue.
const container=document.getElementById("acq-full-queue");
const stage=document.getElementById("acq-queue-stage");
const search=document.getElementById("acq-queue-search");
const form=document.getElementById("acq-queue-filter");
const list=document.getElementById("acq-queue-items");
const status=document.getElementById("acq-queue-status");
const prev=document.getElementById("acq-queue-previous");
const next=document.getElementById("acq-queue-next");
const tally=document.getElementById("acq-queue-position");
const refresh=document.getElementById("acq-queue-refresh");
const PER_PAGE=50;
let cursors=[""],position=0,token=0,hasNext=false;
const t=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=String(txt);if(cls)e.className=cls;return e;};
const nice=n=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString("en-AU"):"Not verified";
const explain=p=>{
 if(Number(p.contact_suppressed)===1||p.status==="disqualified")return "Held · no contact";
 if(!p.contact_email)return "Research only · contact not established";
 if(p.contact_basis==="none")return "Contact source recorded · permission not established";
 return "Contact basis recorded · not independently send-cleared";
};
// This page is the selected job. Do not send the click into a hidden guide.
function nextStep(p){
 if(Number(p.contact_suppressed)===1||p.status==="disqualified")
  return "Do not contact this business. Keep its contact restriction.";
 if(!p.contact_email)
  return "ChatGPT should find a suitable published business email and prepare a relevant personal introduction. There is no manual job for you here.";
 if(p.contact_basis==="none")
  return "ChatGPT should check the published email and business relevance and finish a personal introduction for the existing CRM handoff. You do not need to repeat that research.";
 return "ChatGPT should finish the personal email and hand it to the CRM. The system handles duplicate prevention, sending, unsubscribes and replies. No separate owner approval is required here.";
}
function recordDetail(p){
 const detail=t("section",undefined,"acq-queue-detail");
 detail.hidden=true;
 detail.id="acq-queue-detail-"+p.id;
 detail.setAttribute("aria-label","Research and next action for "+(p.organization_name||"this business"));
 detail.append(t("h3","Research and next action"),
  t("p",p.verified_facts||"Business activity not recorded.","acq-queue-fact"));
 const facts=t("dl",undefined,"acq-queue-facts");
 const entries=[
  ["Business",p.organization_name||"Not recorded"],
  ["Business email",p.contact_email||"Not recorded"],
  ["Contact",p.contact_name||p.contact_role||"Not recorded"],
  ["Source checked",p.source_checked_at?String(p.source_checked_at).slice(0,10):"Not recorded"],
  ["Contact stage",explain(p)],
  ["Campaign",p.campaign_name||"Not assigned"]
 ];
 for(const [label,value] of entries){
  const line=t("div",undefined,"acq-queue-fact-row");
  line.append(t("dt",label),t("dd",value));facts.append(line);
 }
 detail.append(facts,t("h4","What happens next"),t("p",nextStep(p),"acq-queue-next-step"),
  t("p","Opening this review does not approve, send or change a record.","acq-queue-note"));

 const history=t("div",undefined,"acq-queue-history");
 const historyButton=t("button","Show outreach history","acq-queue-history-button");
 historyButton.type="button";history.hidden=true;let loaded=false;
 historyButton.addEventListener("click",async()=>{
  if(loaded){history.hidden=!history.hidden;historyButton.textContent=history.hidden?"Show outreach history":"Hide outreach history";return;}
  history.hidden=false;historyButton.disabled=true;history.replaceChildren(t("p","Checking CRM evidence…","acq-queue-note"));
  try{
   const url=new URL("/api/crm/owner-business-intake",location.origin);url.searchParams.set("prospect_id",p.id);
   const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(res.redirected||!res.headers.get("content-type")?.includes("application/json"))throw Error("Owner sign-in required.");
   const data=await res.json();
   if(!res.ok||!data.ok||data.prospect?.id!==p.id||!Array.isArray(data.events)||!Array.isArray(data.drafts))
    throw Error(data.error||"Verified history unavailable.");
   history.replaceChildren(t("h4","Recorded emails and activity"));
   if(!data.drafts.length&&!data.events.length)history.append(t("p","No outreach or other activity was recorded here.","acq-queue-note"));
   for(const draft of data.drafts){
    const evidence=draft.delivery_status?"Provider record: "+draft.delivery_status+(draft.sent_at?" at "+draft.sent_at:""):"No provider send recorded";
    history.append(t("p",(draft.subject||"Prepared email")+" · "+draft.status+" · "+evidence,"acq-queue-history-line"));
   }
   for(const item of data.events)history.append(t("p",item.event_type+" · "+item.occurred_at,"acq-queue-history-line"));
   history.append(t("p","Drafts and accepted provider sends are not proof of inbox delivery, opens or replies.","acq-queue-note"));
   loaded=true;historyButton.textContent="Hide outreach history";
  }catch(e){history.replaceChildren(t("p",e instanceof Error?e.message:"History could not be checked.","acq-queue-note"));}
  finally{historyButton.disabled=false;}
 });
 detail.append(historyButton,history);
 return detail;
}
function draw(data){
 list.replaceChildren();
 const records=Array.isArray(data.items)?data.items:[];
 for(const p of records){
  const article=t("article",undefined,"acq-queue-card");
  article.id="acq-queue-record-"+p.id;
  article.append(t("strong",p.organization_name||"Organisation"),
   t("p",[p.sector,p.state,p.campaign_name,p.verified_facts].filter(Boolean).join(" · "),"acq-queue-summary"),
   t("span",explain(p),"acq-queue-stage"));
  const buttons=t("div",undefined,"acq-queue-actions");
  const open=t("button","Open business record","acq-queue-btn");
  open.type="button";
  const detail=recordDetail(p);
  const back=t("button","Back to research results","acq-queue-back");back.type="button";back.hidden=true;
  detail.insertBefore(back,detail.firstChild);
  const returnToList=()=>{
   for(const node of list.querySelectorAll(".acq-queue-card"))node.hidden=false;
   form.hidden=false;
   const mine=document.getElementById("owner-manual-records");if(mine)mine.hidden=false;
   const pager=document.querySelector(".acq-queue-pager");if(pager)pager.hidden=false;
   list.classList.remove("acq-queue-single");
   detail.hidden=true;back.hidden=true;open.setAttribute("aria-expanded","false");
   article.scrollIntoView({block:"nearest"});
  };
  back.addEventListener("click",returnToList);
  open.setAttribute("aria-expanded","false");
  open.setAttribute("aria-controls",detail.id);
  open.addEventListener("click",()=>{
   if(!detail.hidden){returnToList();return;}
   for(const panel of list.querySelectorAll(".acq-queue-detail"))panel.hidden=true;
   for(const button of list.querySelectorAll(".acq-queue-btn"))button.setAttribute("aria-expanded","false");
   for(const other of list.querySelectorAll(".acq-queue-card"))other.hidden=other!==article;
   form.hidden=true;
   const mine=document.getElementById("owner-manual-records");if(mine)mine.hidden=true;
   const pager=document.querySelector(".acq-queue-pager");if(pager)pager.hidden=true;
   list.classList.add("acq-queue-single");detail.hidden=false;back.hidden=false;
   open.setAttribute("aria-expanded","true");detail.scrollIntoView({block:"start"});
  });
  buttons.append(open);
  if(/^https:\/\/[^<>\s]+$/i.test(String(p.source_url||""))){
   const link=t("a","Original source","acq-queue-link");
   link.href=p.source_url;link.target="_blank";link.rel="noopener noreferrer";buttons.append(link);
  }
  article.append(buttons,detail);list.append(article);
 }
 if(!records.length)list.append(t("p","No saved CRM organisations match this view. That does not prove the National Research Library is empty.","acq-queue-note"));
 hasNext=Boolean(data.next_after);
 if(hasNext)cursors[position+1]=data.next_after;
 cursors.length=hasNext?position+2:position+1;
 prev.disabled=position===0;next.disabled=!hasNext;
 const first=records.length?position*PER_PAGE+1:0;
 const last=position*PER_PAGE+records.length;
 tally.textContent="Showing "+nice(first)+"–"+nice(last)+" of "+nice(data.matching_total)+" matching CRM records.";
 status.textContent="Live CRM checked. Records are for source and permission review only; no outreach is triggered.";
}
async function load(){
 if(!container)return;
 const run=++token,requestedStage=stage.value,requestedSearch=search.value.trim();
 prev.disabled=true;next.disabled=true;refresh.disabled=true;
 status.textContent="Checking this review page against the live CRM…";
 try{
  const url=new URL("/api/crm/acquisition-workspace",location.origin);
  url.searchParams.set("view","research_queue");url.searchParams.set("stage",requestedStage);
  if(requestedSearch)url.searchParams.set("q",requestedSearch);
  if(cursors[position])url.searchParams.set("after",cursors[position]);
  const response=await fetch(url.toString(),{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(response.status===401)throw Error("Owner sign-in is required. Open My Business Today and sign in.");
  if(response.redirected||!(response.headers.get("content-type")||"").toLowerCase().includes("application/json"))
   throw Error("Owner source unavailable. The list cannot be verified.");
  const data=await response.json();
  if(!response.ok||!data.ok||data.view!=="research_queue"||data.automatic_send!==false||
    data.legal_send_clearance_verified!==false||data.page_limit!==PER_PAGE||data.stage!==requestedStage||
    data.q!==requestedSearch||!Array.isArray(data.items))throw Error(data.error||"Verified CRM page unavailable.");
  if(run===token)draw(data);
 }catch(error){
  if(run===token){status.textContent=error instanceof Error?error.message:"Research queue not available. No contacts are cleared.";tally.textContent="No verified current page.";}
 }finally{if(run===token){refresh.disabled=false;if(!hasNext)next.disabled=true;prev.disabled=position===0;}}
}
form?.addEventListener("submit",event=>{event.preventDefault();position=0;cursors=[""];void load();});
stage?.addEventListener("change",()=>{position=0;cursors=[""];void load();});
next?.addEventListener("click",()=>{if(!hasNext||!cursors[position+1])return;position++;void load();});
prev?.addEventListener("click",()=>{if(!position)return;position--;void load();});
refresh?.addEventListener("click",()=>void load());
document.addEventListener("ewm:prospect-triage-open",event=>{
 const x=event.detail||{};
 if(typeof x.organization_name!=="string"||!x.organization_name.trim())return;
 search.value=x.organization_name.trim().slice(0,80);
 stage.value=["contact_review","basis_recorded"].includes(x.stage)?x.stage:"all";
 position=0;cursors=[""];
 location.hash="#view=browse";
 void load().then(()=>{
  document.getElementById("acq-full-queue")?.scrollIntoView({block:"start"});
 });
});

for(const name of ["ewm:research-contact-reviewed","ewm:contact-basis-reviewed","ewm:national-research-imported"])
 document.addEventListener(name,()=>{position=0;cursors=[""];void load();});
if(container)void load();
