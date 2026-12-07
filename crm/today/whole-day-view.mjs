import {localDay,workdayFor,normalizedInstant,collectOwnerWork,planDay} from "./whole-day-policy.mjs?v=20261108-manual-confirm1";
import {loadReadySocialApprovals} from "../shared/ready-social-approvals.mjs?v=20261108-real-social-approvals1";
import {attachCustomerCompletion,renderMailDecisions} from "./work-controls.mjs?v=20261106-mail-dismiss1";
import {guidedCustomerHref} from "../job/job-policy.mjs?v=20261106-enquiry-routing1";
import {guidedWorkHref} from "../work/work-policy.mjs";
const isApprovedPostingJob=job=>String(job?.id||"").startsWith("social:direct-work-publishing:");
const targetForJob = job => isApprovedPostingJob(job)?"/crm/publish/":
 guidedCustomerHref(job) || guidedWorkHref(job) || job.href || "/crm/agents/";
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x};
const addLink=(text,href,cls="btn")=>{const x=make("a",text,cls);x.href=href;return x};
const dateFmt=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",weekday:"long",day:"numeric",month:"long",year:"numeric"});
const clockFmt=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",hour:"numeric",minute:"2-digit"});
async function read(path){const response=await fetch(path,{cache:"no-store",credentials:"same-origin",headers:{accept:"application/json"}});
 const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||"Could not read saved records");
 return result;
}
const clock=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?clockFmt.format(d):"Time not verified"};
const dueLabel=value=>{
 const date=normalizedInstant(value);
 if(!date)return "No recorded deadline";
 const label="Recorded due: "+dateFmt.format(new Date(date))+" at "+clock(date);
 return Date.parse(date)<Date.now()?"Overdue · "+label:label;
};
function alert(text,link){
 const p=make("p",text,"notice");
 if(link)p.append(" ",addLink(link.label,link.href,"btn"));
 $("alerts").append(p);
}
function jobCard(job,compact=false){
 const article=make("article",undefined,compact?"task task-compact":"task");
 const heading=make("strong",job.title||"Review saved work");
 const section=job.source==="social"?"Marketing":job.source==="prospects"?"Find Customers":
  job.source==="knowledge"?"Research":job.source==="customers"?"Customer work":
  job.source==="assessments"?"Assessment":job.source==="mail"?"Email":
  job.source==="integrations"?"System readiness":job.source==="diagnostics"?"System check":
  job.source==="finance"?"Finance":job.source==="proposals"?"Proposal":"Business";
 const origin=make("p",section+" · "+dueLabel(job.due_at),"muted small");
 const desc=make("p",job.detail||"Review the saved source before acting.","muted");
 const buttons=make("div",undefined,"actions");
 const label=isApprovedPostingJob(job)?"Open posting job":job.source==="social"?"Review & approve":job.source==="prospects"?"Review research":
  job.source==="knowledge"?"Review evidence":"Open job";
 buttons.append(addLink(label,targetForJob(job),"btn primary"));
 article.append(heading,origin,desc,buttons);
 // A guided assessment is complete only when the CRM records the milestone.
 if(!compact && !guidedCustomerHref(job) && !guidedWorkHref(job))attachCustomerCompletion(article,job,load);
 return article;
}
function calendarIssue(error){
 const code=String(error?.message||"calendar_events_unavailable");
 const messages={
  calendar_not_connected:"Google Calendar is not connected to the business system.",
  reauthorization_required:"Google Calendar needs to be reconnected.",
  calendar_read_scope_missing:"Permission to read Calendar busy times is missing.",
  calendar_owner_mismatch:"The connected Calendar account doesn't match the approved owner account.",
  calendar_not_configured:"The business system's Calendar configuration is incomplete.",
  calendar_events_unavailable:"Google Calendar could not confirm the day's busy times.",
  calendar_events_truncated:"The Calendar returned too many events to confirm the whole day.",
  private_blocks_truncated:"Some privately blocked periods could not be checked.",
  "Owner access required.":"Owner sign-in is needed to check Calendar."
 };
 return{message:messages[code]||"Calendar could not confirm your appointments.",link:code==="calendar_not_configured"?
  {label:"Calendar setup",href:"/crm/calendar-setup/"}:
  code==="Owner access required."?{label:"Owner access",href:"/crm/setup/"}:
  {label:"Calendar setup",href:"/crm/calendar-setup/"}};
}
function drawTimeline(jobs,plan,calendar){
 const host=$("day-plan");host.replaceChildren();
 if(!plan.verified){
  const msg=make("p","Calendar availability has not been verified. Jobs are in priority order below, but no free time is assumed.","notice");
  host.append(msg);
  host.append(make("p","Your actions are shown in What needs my decision? above. No unverified time is assigned.","muted"));
  return;
 }
 const blocks=[
  ...plan.commitments.map(x=>({...x,type:"commitment"})),
  ...plan.scheduled.map(x=>({...x,type:"job"})),
  {...plan.lunch,type:"lunch"}
 ].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 if(calendar?.mode==="busy_only")host.append(make("p","Calendar busy periods are checked. Private appointment titles are not shown.","muted"));
 for(const x of blocks){
  const row=make("article",undefined,"timeline-item");
  const slot=make("div",clock(x.start)+" – "+clock(x.end),"timeline-time");
  const detail=make("div",undefined,"timeline-content");
  if(x.type==="job"){
   detail.append(make("strong",x.job.title||"Business action"));
   detail.append(make("p",x.job.source==="social"?"Marketing":x.job.source==="prospects"?"Prepared email":x.job.source,"muted"));
   if(x.deadline_at_risk)detail.append(make("p","Attention: the saved deadline is before this proposed finish time.","notice"));
   detail.append(addLink("Open job",targetForJob(x.job),"btn"));
  }else if(x.type==="lunch"){
   detail.append(make("strong","Lunch break"),make("p","Protected 45 minutes","muted"));
  }else{
   const label=x.kind==="confirmed_consultation"?"Confirmed customer appointment":x.kind==="owner_absence"?"Blocked personal time":"Calendar commitment";
   detail.append(make("strong",label),make("p","Existing Calendar commitment; nothing has been booked or moved.","muted"));
  }
  row.append(slot,detail);host.append(row);
 }
 if(!plan.scheduled.length&&!plan.commitments.length)host.append(make("p","No work blocks or appointments were returned for this verified day.","muted"));
 host.append(make("p","Suggested timings only. Refresh after an appointment or task changes.","muted small"));
}
function showAllJobs(host,items,empty){
 host.replaceChildren();
 if(!items.length){host.append(make("p",empty,"muted"));return}
 const top=items.slice(0,3),rest=items.slice(3);
 for(let i=0;i<top.length;i++){
  const card=jobCard(top[i]);
  if(i===0){card.classList.add("priority-next");card.prepend(make("p","Your next action","priority-caption"));}
  host.append(card);
 }
 if(rest.length){
  const extra=make("details");extra.className="more-decisions";
  extra.append(make("summary","See "+rest.length+" more saved action"+(rest.length===1?"":"s")));
  for(const job of rest)extra.append(jobCard(job));host.append(extra);
 }
}
function showUpcoming(jobs,plan){
 const host=$("upcoming-jobs");host.replaceChildren();
 if(!plan.verified)host.append(make("p","Unassigned work remains in priority order until Calendar availability can be checked.","muted"));
 const later=[...jobs.upcoming,...(plan.verified?plan.overflow:[])];
 if(!later.length){host.append(make("p","No future-due or overflow jobs were returned in the checked sources.","muted"));return}
 host.append(make("p",later.length+" jobs are upcoming or could not fit in this workday. They have not been removed or marked complete.","notice"));
 for(const j of later)host.append(jobCard(j,true));
}
function showDelegated(jobs){
 const host=$("specialist-jobs");host.replaceChildren();
 $("delegated-count").textContent="("+jobs.delegated.length+")";
 if(!jobs.delegated.length){host.append(make("p","No specialist draft or monitoring items were returned by checked sources.","muted"));return}
 for(const j of jobs.delegated)host.append(jobCard(j,true));
 if(jobs.partial)host.append(make("p","Some source lists are incomplete; open the agent workspace for more details.","notice"));
}
let run=0;
async function load(){
 const version=++run,now=new Date(),day=workdayFor(now);
 const future=day!==localDay(now);
 $("day-title").textContent=future?"Next workday: "+dateFmt.format(new Date(day+"T12:00:00Z")):"Today: "+dateFmt.format(now);
 $("day-subtitle").textContent=future?
  "Planning ahead using current saved work. Refresh on the workday for new appointments and tasks.":
  "Your full workday, across customers, marketing, research, proposals and follow-ups.";
 $("status").textContent="Checking all saved work, email and Calendar…";
 $("refresh").disabled=true;
 const results=await Promise.allSettled([
  read("/api/crm/today-summary"),read("/api/crm/agent-operations"),
  read("/api/crm/communications/messages?folder=INBOX"),read("/api/crm/calendar/events?day="+encodeURIComponent(day)),
  read("/api/crm/social-one-click-review"),read("/api/crm/social-direct-handoff"),
  loadReadySocialApprovals(read),read("/api/crm/social-manual-due")
 ]);
 if(version!==run)return;
 let [a,b,c,d]=results.map(x=>x.status==="fulfilled"?x.value:null);
 let fallback=null;
 if(!a){
  try {
   const basic=await read("/api/crm/customer-work");
   if(basic.verified===true&&Array.isArray(basic.items)){
    fallback=basic;
    a={ordered_plan:{items:[]},active_opportunities:{items:basic.items,capped:basic.capped},
      source_failures:["detailed_customer_summary"],partial:true};
   }
  }catch{}
 }
 if(version!==run)return;
 const socialReview=results[4].status==="fulfilled"?results[4].value:null;
 const directWork=results[5].status==="fulfilled"?results[5].value:null;
 const socialReady=results[6].status==="fulfilled"?results[6].value:null;
 const manualDue=results[7].status==="fulfilled"?results[7].value:null;
 const jobs=collectOwnerWork(a,b,c,day,socialReview,directWork,socialReady,manualDue);
 const verified=!!d?.source_verified&&Array.isArray(d?.events)&&d.date===day;
 const plan=planDay({day,owner:jobs.owner,events:verified?d.events:[],calendarVerified:verified,now});
 $("alerts").replaceChildren();
 const coverage=$("coverage-notes");coverage.replaceChildren();
 for(const warning of jobs.warnings)coverage.append(make("p",warning,"muted"));
 if(!socialReview)coverage.append(make("p","Older video approval records could not be checked. No new approval has been assumed.","muted"));
 if(!socialReady)coverage.append(make("p","Finished image/video batch approval records could not be verified. Refresh Today; do not treat a missing card as completed work.","muted"));
 if(socialReady?.held?.length)coverage.append(make("p",socialReady.held.length+" saved social batch"+(socialReady.held.length===1?" needs":"es need")+" a producer correction before approval. No approval is required for those batches.","muted"));
 if(!directWork)coverage.append(make("p","Approved publishing handoffs could not be checked. No new schedule is assumed ready.","muted"));
 if(!manualDue)coverage.append(make("p","Recent manual posting confirmations could not be checked. Missing jobs are not considered completed.","muted"));
 if(fallback)coverage.append(make("p","Basic customer commitments were loaded from "+fallback.items.length+
  " current saved records. Detailed customer summary still needs a separate repair.","muted"));
 if(fallback?.capped)coverage.append(make("p","The basic customer list is capped at 100; open Customers for all records.","muted"));
 if(!verified){
  const issue=calendarIssue(results[3].status==="rejected"?results[3].reason:new Error("calendar_events_unavailable"));
  alert(issue.message+" Times cannot be assigned until Calendar is checked.",issue.link);
 }
 if(!a)alert("Customer records remain unavailable, so this is not a complete business day. Open Customers before starting research.",{label:"Open Customers",href:"/crm/customers/"});
 if(jobs.owner.length===0&&jobs.partial)alert("The list cannot be certified empty because some sources were unavailable.");
 drawTimeline(jobs,plan,d);
 const nonMail=jobs.owner.filter(x=>x.source!=="mail");
 showAllJobs($("owner-work"),nonMail,"No other decisions require your attention in the sources checked.");
 const mailState=renderMailDecisions(c,b,load);
 const mailPanel=$("mail-review-details"),mailSummary=$("mail-review-summary");
 if(mailState?.pending>0){
  mailPanel.open=true;
  mailSummary.textContent=mailState.pending+" email"+(mailState.pending===1?"":"s")+" needing a decision";
 }else if(mailState?.available){
  mailPanel.open=false;mailSummary.textContent="Email review — nothing requiring a decision";
 }else{
  mailPanel.open=false;mailSummary.textContent="Email review — could not confirm";
 }
 $("owner-count").textContent=nonMail.length+" other action"+(nonMail.length===1?"":"s")+
  (mailState?.pending>0?" · "+mailState.pending+" email"+(mailState.pending===1?"":"s"):"");
 const nextEvent=plan.verified?plan.commitments.filter(x=>Date.parse(x.end)>now.getTime()).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0]:null;
 $("calendar-next").textContent=!plan.verified?"Calendar times not confirmed — the work list is still available.":
  nextEvent?"Next Calendar commitment: "+clock(nextEvent.start)+" – "+clock(nextEvent.end)+". Its details remain private.":
  "No further Calendar commitments in the checked working day.";
 showDelegated(jobs);
 showUpcoming(jobs,plan);
 $("counts").textContent=jobs.owner.length+" decision blocks · "+plan.scheduled.length+" planned · "+
  (plan.verified?plan.overflow.length+" to reschedule":"times not verified");
 $("status").textContent=jobs.partial||!plan.verified||!socialReview||!socialReady?
  "Saved actions are shown. Some records or Calendar times could not be verified; see the details below.":
  "Your priorities are ready. The system has not sent messages, booked appointments or marked work complete.";
 $("refresh").disabled=false;
}
$("refresh").addEventListener("click",()=>void load());
void load();