import {prepareCommunicationsGuide,groupVerifiedCustomerActions} from "./owner-mail-policy.mjs";
const $=id=>document.getElementById(id);
const root=$("owner-mail-guide");
const summary=$("owner-mail-summary");
const alerts=$("owner-mail-warnings");
const list=$("owner-mail-actions");
const brief=$("owner-mail-brief");
const overview=$("owner-mail-overview");
const refresh=$("owner-mail-refresh");
const detail=$("owner-mail-workspace");
const selectedEnquiry=new URLSearchParams(location.search).get("focus_enquiry");
const focusedMessage=new URLSearchParams(location.search).get("focus_message");
let view=null,selected=null,pendingMessageId=focusedMessage&&focusedMessage.length<=200&&!/[\\x00-\\x1f]/.test(focusedMessage)?focusedMessage:null,loadingId=0;
const create=(tag,value,cls)=>{
 const n=document.createElement(tag);
 if(value!==undefined&&value!==null)n.textContent=String(value);
 if(cls)n.className=cls;
 return n;
};
const acceptJSON=async url=>{
 const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 const type=res.headers.get("content-type")||"";
 if(res.status===401)throw Error("Owner sign-in required");
 if(res.redirected||!type.toLowerCase().includes("application/json"))throw Error("Owner data could not be checked");
 const body=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(body.error||"Source unavailable");
 return body;
};
const detailOpen=(target)=>{
 detail.open=true;
 const n=target?document.querySelector(target):detail;
 n?.scrollIntoView({behavior:"smooth",block:"start"});
};
function revealMessage(){
 if(!pendingMessageId)return;
 const items=document.querySelectorAll(".inbox-message");
 const item=[...items].find(x=>x.dataset.messageId===pendingMessageId);
 if(item){
  item.scrollIntoView({behavior:"smooth",block:"center"});
  item.focus({preventScroll:true});
  pendingMessageId=null;
 }else detailOpen("#inbox-items");
}
function openMailMessage(id){
 pendingMessageId=id||null;
 detail.open=true;
 const folder=$("mail-folder");
 if(folder&&folder.value!=="INBOX"){
  folder.value="INBOX";
  folder.dispatchEvent(new Event("change",{bubbles:true}));
 }else revealMessage();
}
function addFact(dl,label,value){
 const row=create("div",null,"owner-mail-fact");
 row.append(create("dt",label),create("dd",value));
 dl.append(row);
}
function selectAdvice(item){
 selected=item;brief.replaceChildren();
 const head=create("div",null,"owner-mail-brief-head");
 head.append(create("h3",item.title),create("p",item.customer_name,"owner-mail-muted"));
 brief.append(head);
 const primary=create("div",null,"owner-mail-next-action");
 primary.append(create("p",item.what,"owner-mail-main-action"));
 primary.append(create("p",item.why,"owner-mail-main-why"));
 primary.append(create("p",item.when,"owner-mail-main-when"));
 const actions=create("div",null,"owner-mail-buttons");
 if(item.message_id){
  const open=create("button","Open exact customer message","owner-mail-button primary");
  open.type="button";
  open.addEventListener("click",()=>openMailMessage(item.message_id));
  actions.append(open);
 }
 const customer=create("a",item.message_id?"Open customer record":"Open exact customer task","owner-mail-button"+(item.message_id?"":" primary"));
 customer.href=item.href;
 actions.append(customer);
 primary.append(actions);brief.append(primary);
 const details=create("details",null,"owner-mail-detail-steps");
 details.append(create("summary","See the full instructions and checks"));
 const facts=create("dl",null,"owner-mail-facts");
 for(const [label,text] of [["Who",item.who],["What",item.what],["Where",item.where],["When",item.when],["Why",item.why]])addFact(facts,label,text);
 details.append(facts,create("h4","How to complete this safely"));
 const steps=create("ol",null,"owner-mail-steps");
 for(const step of item.how)steps.append(create("li",step));
 details.append(steps,create("h4","Questions to check"));
 const questions=create("ul",null,"owner-mail-steps");
 for(const step of item.questions)questions.append(create("li",step));
 details.append(questions);
 const finish=create("div",null,"owner-mail-finish");
 finish.append(create("strong","What confirms this is finished"),create("p",item.done_when));
 details.append(finish,create("p","Source: "+item.evidence,"owner-mail-muted"));
 const copy=create("button","Copy complete action brief","owner-mail-button");
 copy.type="button";
 copy.addEventListener("click",async()=>{
  const content=[
   "Customer: "+item.customer_name,"Action: "+item.title,
   ...[["Who",item.who],["What",item.what],["Where",item.where],["When",item.when],["Why",item.why]].map(x=>x.join(": ")),
   "How:",...item.how.map((x,i)=>(i+1)+". "+x),
   "Questions to check:",...item.questions.map((x,i)=>(i+1)+". "+x),
   "Finished when: "+item.done_when,
   "Source: "+item.evidence,
   "Nothing was saved, sent or marked finished by this advice."
  ].join("\n");
  try{await navigator.clipboard.writeText(content);copy.textContent="Brief copied";}
  catch{copy.textContent="Copy unavailable — read the details above";}
 });
 details.append(copy);brief.append(details);
 brief.hidden=false;
 brief.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function present(view){
 alerts.replaceChildren();list.replaceChildren();summary.replaceChildren();
 const warnings=view.warnings;
 if(warnings.length)for(const warning of warnings)alerts.append(create("p",warning,"owner-mail-warning"));
 else alerts.append(create("p","The saved sources responded. Read the actual latest Lark conversation before making contact.","owner-mail-muted"));
 const cards=[
  ["Inbox messages in checked window",view.inbox_count===null?"Not checked":view.inbox_count+(view.inbox_count>=20?"+":"")],
  ["Sent records in checked window",view.sent_count===null?"Not checked":view.sent_count+(view.sent_count>=20?"+":"")],
  ["Owner actions to review",view.inboxReady&&view.customerReady?view.actions.length:"Incomplete"]
 ];
 for(const [label,num] of cards){
  const card=create("div",null,"owner-mail-kpi");
  card.append(create("strong",num),create("span",label));
  summary.append(card);
 }
 overview.textContent="Saved Inbox and Sent evidence only · Last recorded Inbox sync: "+view.last_synced+
  ". A message is not automatically unanswered and a Sent entry does not prove delivery to the recipient.";
 if(!view.actions.length){
  list.append(create("p",warnings.length?"A complete list of actions could not be established. Open the original Inbox and customer records to review.":"No Inbox messages or overdue saved customer actions were found in the limited records checked. Older messages and unsynced changes may still exist.","owner-mail-muted"));
  brief.hidden=true;return;
 }
 const tasks=view.actions;
 const filtered=selectedEnquiry&&/^[a-f0-9-]{36}$/i.test(selectedEnquiry)
  ?tasks.filter(x=>x.href.includes(encodeURIComponent(selectedEnquiry))):tasks;
 if(!filtered.length&&selectedEnquiry){
  list.append(create("p","No recent checked Inbox message or overdue commitment was found for this customer in the available window. This does not prove there is no follow-up to do.","owner-mail-muted"));
 }
 // Link only by verified customer record ID, not name or sender text. Preserve
 // related messages and saved commitments under the same customer card.
 const groups=groupVerifiedCustomerActions(filtered);
 const visible=groups.slice(0,5),later=groups.slice(5);
 const showGroup=(group,host)=>{
  const card=create("article",null,"owner-mail-group");
  const primary=group.primary;
  card.append(create("strong",primary.customer_name));
  card.append(create("p",primary.title+" · "+primary.when,"owner-mail-group-text"));
  const controls=create("div",null,"owner-mail-buttons");
  if(primary.message_id){
   const open=create("button","Open exact Inbox message","owner-mail-button primary");
   open.type="button";open.addEventListener("click",()=>openMailMessage(primary.message_id));
   controls.append(open);
  }else{
   const open=create("a",primary.kind==="restricted"?"Review restricted customer record":"Open customer task","owner-mail-button primary");
   open.href=primary.href;controls.append(open);
  }
  const guideButton=create("button","Why this action?","owner-mail-button");
  guideButton.type="button";guideButton.addEventListener("click",()=>selectAdvice(primary));
  controls.append(guideButton);card.append(controls);
  if(group.additional.length){
   const extra=create("details",null,"owner-mail-related");
   extra.append(create("summary",group.additional.length+" other saved item"+(group.additional.length===1?"":"s")+" for this customer"));
   for(const item of group.additional){
    const button=create("button",item.title+" — "+item.when,"owner-mail-list-item");
    button.type="button";button.addEventListener("click",()=>selectAdvice(item));extra.append(button);
   }
   card.append(extra);
  }
  host.append(card);
 };
 for(const group of visible)showGroup(group,list);
 if(later.length){
  const more=create("details",null,"owner-mail-more");
  more.append(create("summary","See "+later.length+" more customer action"+(later.length===1?"":"s")));
  for(const group of later)showGroup(group,more);
  list.append(more);
 }
 brief.hidden=true;
 if(groups.length===1&&groups[0].actions.length===1)selectAdvice(groups[0].primary);
}
async function load(){
 if(!root)return;
 const seq=++loadingId;
 summary.replaceChildren();alerts.replaceChildren();list.replaceChildren();
 brief.hidden=true;selected=null;
 refresh.disabled=true;overview.textContent="Reading the latest saved customer and mail records…";
 const results=await Promise.allSettled([
  acceptJSON("/api/crm/communications/messages?folder=INBOX"),
  acceptJSON("/api/crm/enquiries"),
  acceptJSON("/api/crm/communications/messages?folder=SENT")
 ]);
 if(seq!==loadingId)return;
 refresh.disabled=false;
 const [inbox,enquiries,sent]=results.map(x=>x.status==="fulfilled"?x.value:null);
 view=prepareCommunicationsGuide({inbox,enquiries,sent});
 present(view);
 const denied=results.some(x=>x.status==="rejected"&&/sign-in/i.test(String(x.reason)));
 if(denied){
  const auth=create("a","Sign in to the owner workspace","owner-mail-button");
  auth.href="/api/crm/owner-session?return=%2Fcrm%2Fcommunications%2F";
  alerts.append(auth);
 }
 if(results.some(x=>x.status==="rejected")) {
  alerts.append(create("p","Some records could not be checked. This guide will not assume the missing work is complete.","owner-mail-muted"));
 }
}
document.addEventListener("ewm:mail-inbox-rendered",()=>{
 revealMessage();
 // Re-read only after the original source itself refreshes. The guide has no write path.
 if(root&&!refresh.disabled)void load();
});
refresh?.addEventListener("click",()=>void load());
if(location.hash.startsWith("#ack=")||pendingMessageId)detail.open=true;
if(pendingMessageId)queueMicrotask(()=>revealMessage());
if(root)void load();
