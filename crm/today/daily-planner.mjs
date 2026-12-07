// Today is the owner's daily personal timetable, not a second operational dashboard.
import {localDay,workdayFor,normalizedInstant,collectOwnerWork,suggestDay} from "./whole-day-policy.mjs?v=20261109-personal1";
import {loadReadySocialApprovals} from "../shared/ready-social-approvals.mjs?v=20261108-real-social-approvals1";
import {guidedCustomerHref} from "../job/job-policy.mjs?v=20261106-enquiry-routing1";
import {guidedWorkHref} from "../work/work-policy.mjs";
import {chatTaskHref} from "./work-chat-policy.mjs?v=20261116-work-link1";
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const fmtDate=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",weekday:"long",day:"numeric",month:"long",year:"numeric"});
const fmtTime=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",hour:"numeric",minute:"2-digit"});
const time=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?fmtTime.format(d):"Time to confirm"};
const dayLabel=d=>fmtDate.format(new Date(d+"T12:00:00Z"));
const isPosting=j=>String(j.id||"").startsWith("social:direct-work-publishing:");
const isWorkTaskRun=j=>String(j.id||"").startsWith("work-run:");
// Work-chat URL validation is shared with test coverage in work-chat-policy.mjs.
const target=j=>isWorkTaskRun(j)?"/crm/social-job/?id="+encodeURIComponent(String(j.origin?.id||"")):j.source==="personal"?null:["customer_followup","campaign_management"].includes(j.source)?j.href:isPosting(j)?"/crm/publish/":
 (j.source==="native"&&j.href?.startsWith("/crm/")?j.href:null)||
 guidedCustomerHref(j)||guidedWorkHref(j)|| (j.href?.startsWith("/crm/")?j.href:null)||"/crm/work/?next=1";
const section=j=>({customers:"Customer",assessments:"Assessment",social:"Social media",
 proposals:"Proposal",personal:"Personal task",work_task_run:"Production task",customer_followup:"Customer follow-up",campaign_management:"Find More Customers",mail:"Email",prospects:"Finding customers",
 finance:"Payment",integrations:"Connection",native:"Decision",knowledge:"Research"}[j.source]||"Business");
const makeAction=(label,href,cls="btn primary")=>{const a=el("a",label,cls);a.href=href;return a;};
const status=msg=>{$("status").textContent=msg};
async function read(path){
 const r=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))throw Error("Owner sign-in is needed.");
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(data.error||"Source unavailable");return data;
}
async function savePersonal(body){
 const response=await fetch("/api/crm/owner-planner",{method:"POST",credentials:"same-origin",cache:"no-store",
  headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body)});
 if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))throw Error("Sign in to the CRM.");
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.ok)throw Error(result.error||"The personal task was not saved.");return result;
}
async function saveWorkRun(body){
 const response=await fetch("/api/crm/owner-work-runs",{method:"POST",credentials:"same-origin",cache:"no-store",
  headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body)});
 if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))throw Error("Sign in to the CRM.");
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.ok)throw Error(result.error||"The Work run was not recorded.");return result;
}
const asIso=(day,hhmm)=>{
 // Convert a Melbourne-local time without relying on the user's computer time zone.
 const guessDay=new Date(day+"T12:00:00Z");
 const [hour,minute]=hhmm.split(":").map(Number);
 let guess=Date.UTC(guessDay.getUTCFullYear(),guessDay.getUTCMonth(),guessDay.getUTCDate(),0,0);
 const target=Date.UTC(guessDay.getUTCFullYear(),guessDay.getUTCMonth(),guessDay.getUTCDate(),hour,minute);
 const fmt=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 for(let i=0;i<4;i++){
  const p=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(x=>[x.type,x.value]));
  const got=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute));
  guess+=target-got;
 }
 return new Date(guess).toISOString();
};
function personalJobs(data,day){
 const open=Array.isArray(data?.tasks)?data.tasks.filter(x=>x.status==="open"):[];
 return open.map(x=>{
  const due=asIso(x.day,x.time),overdue=x.day<day;
  return {id:"personal:"+x.id,source:"personal",kind:"personal",title:x.title,
   detail:overdue?"Unfinished from "+x.day:"You added this task",
   due_at:due,priority:overdue?0:2,minutes:Number(x.minutes)||30,
   preferred_time:x.day===day?x.time:null,origin:x};
 });
}
function addPersonalControls(host,job,compact=false){
 if(job.source!=="personal")return;
 const actions=el("div",undefined,"planner-action-row");
 const done=el("button",compact?"Done":"Done — I finished this","btn primary");
 done.type="button";
 done.onclick=async()=>{
  done.disabled=true;status("Saving your completed personal task…");
  try{await savePersonal({action:"complete",id:job.origin.id,confirmed:true});await load();
   status("Personal task marked done by you. No external email, appointment or posting was claimed.");
  }catch(e){status(e.message||"Could not save completion.");done.disabled=false}
 };
 actions.append(done);
 const details=el("details",undefined,"planner-move");
 details.append(el("summary","Move to another time"));
 const form=el("form",undefined,"planner-inline-form");
 const date=el("input");date.type="date";date.value=job.origin.day;date.required=true;date.setAttribute("aria-label","New date");
 const clock=el("input");clock.type="time";clock.value=job.origin.time;clock.required=true;clock.min="06:00";clock.max="22:59";clock.setAttribute("aria-label","New time");
 const save=el("button","Save new time","btn");save.type="submit";
 form.append(date,clock,save);
 form.addEventListener("submit",async e=>{
  e.preventDefault();save.disabled=true;status("Moving personal task…");
  try{await savePersonal({action:"postpone",id:job.origin.id,day:date.value,time:clock.value});
   await load();status("Personal task moved. No Calendar appointment was changed.");
  }catch(error){status(error.message||"Could not move this task.");save.disabled=false}
 });
 details.append(form);actions.append(details);host.append(actions);
}
function addWorkRunControls(host,job,compact=false){
 if(job.source!=="work_task_run")return;
 const actions=el("div",undefined,"planner-action-row");
 const open=makeAction("Open posting job",target(job),"btn primary");
 actions.append(open);
 host.append(actions);
}
function jobContents(host,job,short=false){
 host.append(el("strong",job.title||"Open your next job"));
 const line=[section(job),job.detail].filter(Boolean).join(" · ");
 if(!short&&line)host.append(el("p",line,"muted"));
 if(job.source==="personal"){addPersonalControls(host,job,short);return}
 if(job.source==="work_task_run"){addWorkRunControls(host,job,short);return}
 host.append(makeAction("Open job",target(job),"btn primary"));
}
function drawNext(plan,jobs,now){
 const host=$("next-details"),timeEl=$("next-time");host.replaceChildren();
 const ordered=plan.scheduled.filter(b=>b.job).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 const missed=ordered.filter(b=>Date.parse(b.end)<=now.getTime())
  .sort((a,b)=>(a.job.priority||0)-(b.job.priority||0)||Date.parse(a.start)-Date.parse(b.start));
 const next=missed[0]||ordered.find(b=>Date.parse(b.end)>now.getTime())||ordered[0];
 const unscheduled=plan.overflow[0]||jobs.owner[0];
 if(!next&&!unscheduled){
  timeEl.textContent="No action due";host.append(el("p","You have no verified personal action waiting in the sources checked.","muted"));return;
 }
 const job=next?.job||unscheduled;
 timeEl.textContent=next?((missed.length?"Time passed · ":"")+time(next.start)+" – "+time(next.end)+(plan.provisional?" · Suggested":"")):"Time not assigned";
 jobContents(host,job);
 if(plan.provisional)host.append(el("p","Suggested only — Google Calendar appointments could not be checked.","planner-caution"));
}
function showTimeline(plan,day){
 const host=$("day-plan");host.replaceChildren();
 if(plan.provisional)host.append(el("p","Suggested times only. Your Calendar could not confirm appointments, so these may overlap existing commitments.","planner-caution"));
 const blocks=[
  ...plan.commitments.map(x=>({...x,type:"commitment"})),
  ...plan.scheduled.map(x=>({...x,type:"job"})),
  ...(plan.lunch?[{...plan.lunch,type:"lunch"}]:[])
 ].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 for(const block of blocks){
  const row=el("article",undefined,"planner-block");
  const slot=el("div",time(block.start)+" – "+time(block.end),"planner-slot");
  const contents=el("div",undefined,"planner-block-content");
  if(block.type==="job"){
   const j=block.job;row.classList.add("planner-block-job");
   jobContents(contents,j,true);
   if(block.owner_chosen_time)contents.append(el("p","Time you chose","planner-hint"));
   else if(plan.provisional)contents.append(el("p","Suggested time — appointment conflicts unknown","planner-hint"));
   if(block.deadline_at_risk)contents.append(el("p","Deadline may be at risk","planner-caution"));
  }else if(block.type==="lunch"){
   row.classList.add("planner-rest");contents.append(el("strong","Lunch"),el("p","45 minutes reserved","muted"));
  }else{
   row.classList.add("planner-commitment");
   const label=block.kind==="confirmed_consultation"?"Confirmed customer appointment":
    block.kind==="owner_absence"?"Personal commitment / unavailable":"Calendar commitment";
   contents.append(el("strong",label),el("p","Existing booking — not changed by Today","muted"));
  }
  row.append(slot,contents);host.append(row);
 }
 if(!blocks.length)host.append(el("p","No appointments or timed jobs are available for this date.","muted"));
 const overflow=$("unscheduled-jobs");overflow.replaceChildren();
 if(plan.overflow.length){
  overflow.append(el("h3","Still needs time ("+plan.overflow.length+")"));
  overflow.append(el("p","These tasks are not complete. There is no free verified work slot for them today.","muted"));
  for(const job of plan.overflow){
   const row=el("article",undefined,"planner-overflow");
   jobContents(row,job);
   if(job.conflict)row.append(el("p","The time you chose overlaps lunch, another task or a commitment. Move this personal task to an available time.","planner-caution"));
   overflow.append(row);
  }
 }
}
function upcoming(jobs,day){
 const host=$("upcoming-jobs");host.replaceChildren();
 const sorted=[...jobs].sort((a,b)=>String(a.due_at||"~").localeCompare(String(b.due_at||"~")));
 $("upcoming-count").textContent="("+sorted.length+")";
 if(!sorted.length){host.append(el("p","No upcoming saved personal jobs.","muted"));return}
 for(const j of sorted){
  const row=el("article",undefined,"planner-upcoming-job");
  row.append(el("p",j.due_at?new Date(j.due_at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}):"Time not set","planner-hint"));
  jobContents(row,j);host.append(row);
 }
}
let counter=0;
async function load(){
 const id=++counter,now=new Date(),day=workdayFor(now);
 $("day-title").textContent="Today — "+dayLabel(day);
 $("day-subtitle").textContent="Your calls, appointments, approvals and personal tasks in one place.";
 $("refresh").disabled=true;status("Checking saved tasks and Calendar…");
 const queries=[
  read("/api/crm/today-summary"),read("/api/crm/agent-operations"),
  read("/api/crm/communications/messages?folder=INBOX"),
  read("/api/crm/calendar/events?day="+encodeURIComponent(day)),
  read("/api/crm/social-one-click-review"),read("/api/crm/social-direct-handoff"),
  loadReadySocialApprovals(read),read("/api/crm/social-manual-due"),
  read("/api/crm/native-agents?view=today"),
  read("/api/crm/owner-planner"),
  read("/api/crm/customer-followups"),
  read("/api/crm/campaign-directions"),
   read("/api/crm/campaign-approval-queue?summary=1"),
  read("/api/crm/owner-work-runs?day="+encodeURIComponent(day))
 ];
 const results=await Promise.allSettled(queries);
 if(id!==counter)return;
 const value=i=>results[i].status==="fulfilled"?results[i].value:null;
 let today=value(0);const agent=value(1),mail=value(2),calendar=value(3);
 if(!today){try{const basic=await read("/api/crm/customer-work");if(basic.verified===true&&Array.isArray(basic.items))today={ordered_plan:{items:[]},active_opportunities:{items:basic.items}}}catch{}}
 if(id!==counter)return;
 const jobs=collectOwnerWork(today,agent,mail,day,value(4),value(5),value(6),value(7));
 // Retire the overlapping automated posting reminder. One calendar job owns each production run.
 jobs.owner=jobs.owner.filter(j=>!isPosting(j));
 jobs.upcoming=jobs.upcoming.filter(j=>!isPosting(j));
 const personal=value(9),native=value(8),followups=value(10);
 // Pause/closure decisions hide previous customer opportunity jobs without
 // modifying the underlying CRM opportunities, proposals or message records.
 const hiddenOpportunities=new Set(Array.isArray(followups?.suppressed_opportunity_ids)?
  followups.suppressed_opportunity_ids:[]);
 const isHidden=j=>j.source==="customers"&&
  hiddenOpportunities.has(String(j.origin?.opportunity_id||j.origin?.source_id||""));
 if(followups){jobs.owner=jobs.owner.filter(j=>!isHidden(j));
  jobs.upcoming=jobs.upcoming.filter(j=>!isHidden(j));}
 const manual=personalJobs(personal,day),upcomingJobs=[...jobs.upcoming];
 const campaigns=value(11);
  const campaignApprovals=value(12);
  const workRuns=value(13);
  for(const item of Array.isArray(campaignApprovals?.campaigns)?campaignApprovals.campaigns:[]){
   if(!item?.campaign_id||!(item.approval_needed||item.activation_pending))continue;
   jobs.owner.push({
    id:"campaign:outreach-approval:"+item.campaign_id,
    source:"campaign_management",kind:"campaign_outreach_approval",
    title:item.activation_pending?"Complete approved outreach allocation: "+item.name:
     "Approve prepared outreach: "+item.name,
    detail:item.activation_pending?
     "The sample emails have been approved; set the campaign's sending share before new campaign emails can be sent.":
     "AI has prepared complete sample emails. Check the audience, full messages, contact evidence and 30-day scope before authorising outreach.",
    href:"/crm/acquisition/#approve-"+encodeURIComponent(item.campaign_id),
    due_at:asIso(day,"09:00"),priority:1,minutes:15
   });
  }
 if(workRuns?.ok===true&&Array.isArray(workRuns.runs)){
  for(const run of workRuns.runs){
   if(run.status!=="open"||!chatTaskHref(run))continue;
   jobs.owner.push({
    id:"work-run:"+run.id,source:"work_task_run",kind:"work_task_run",
    title:String(run.title||"Run Work production task"),
    detail:(run.day<day?"Unfinished from "+run.day+" · ":"")+String(run.detail||"Open the existing Work task, run it manually, and check that its result was recorded in the CRM."),
    action_label:String(run.action_label||"Open Work task"),
    href:String(run.chat_url||""),origin:run,
    due_at:asIso(run.day,run.time),preferred_time:run.day===day?run.time:null,
    minutes:Number(run.minutes)||60,priority:4,approval:"manual_work_task_run"
   });
  }
 }
 if(campaigns?.needs_task_update){
  jobs.owner.push({
   id:"campaign:task-directions:v"+campaigns.plan?.revision,
   source:"campaign_management",kind:"research_task_update",
   title:"Update AI prospect research instructions",
   detail:"A campaign plan changed. Open the existing ONE National Prospect Intelligence task instructions, apply the latest version, and confirm in Find More Customers.",
   href:"/crm/acquisition/#campaign-handoff",due_at:asIso(day,"09:00"),priority:1,minutes:15
  });
 }
 for(const item of Array.isArray(campaigns?.upcoming_renewals)?campaigns.upcoming_renewals:[]){
  if(!item?.campaign_id||!item?.review_due)continue;
  const renewal={
   id:"campaign:renewal:"+item.campaign_id+":"+item.expires,
   source:"campaign_management",kind:"campaign_renewal",
   title:"Review next 30 days: "+item.name,
   detail:"Review actual campaign results, research progress, replies, approvals and AI advice. Continue, modify, pause or finish before the cycle ends "+item.expires+".",
   href:"/crm/acquisition/#campaign-"+encodeURIComponent(item.campaign_id),
   due_at:asIso(item.review_due,"09:00"),priority:2,minutes:30
  };
  if(item.review_due<=day)jobs.owner.push(renewal);else upcomingJobs.push(renewal);
 }
 const followupJob=(item,priority)=>({
  id:item.id,source:"customer_followup",kind:"customer_reengagement",
  title:item.contact_hold?"Review contact restriction before any customer contact":
   "Follow up with "+String(item.name||"customer"),
  detail:item.contact_hold?"A contact restriction is recorded. Do not call until it has been checked.":
   "Customer asked to be contacted again. Open the original notes and check their wishes before contacting them.",
  href:item.href,due_at:asIso(item.followup_day,"09:00"),priority,minutes:30,
  approval:"existing_customer_contact_rules",origin:item
 });
 for(const item of Array.isArray(followups?.due)?followups.due:[]){
  if(item?.customer_id&&item?.followup_day)jobs.owner.push(followupJob(item,item.followup_day<day?0:1));
 }
 for(const item of Array.isArray(followups?.upcoming)?followups.upcoming:[]){
  if(item?.customer_id&&item?.followup_day)upcomingJobs.push(followupJob(item,1));
 }
 for(const t of manual){
  if(t.origin.day>day)upcomingJobs.push(t);
  else jobs.owner.push(t);
 }
 const keys=new Set(jobs.owner.map(j=>j.id));
 for(const t of Array.isArray(native?.owner_decisions)?native.owner_decisions:[]){
  const key="native:"+String(t.id||"");
  if(!t.id||keys.has(key)||t.source==="social"&&jobs.owner.some(j=>j.source==="social"))continue;
  const href="/crm/work/?native_id="+encodeURIComponent(String(t.id));
  jobs.owner.push({id:key,source:"native",kind:"agent",title:String(t.title||"Owner decision"),
   detail:String(t.detail||""),href,due_at:normalizedInstant(t.due_at),minutes:20,priority:3});
  keys.add(key);
 }
 jobs.owner.sort((a,b)=>a.priority-b.priority||String(a.due_at||"~").localeCompare(String(b.due_at||"~"))||a.id.localeCompare(b.id));
 const valid=!!calendar?.source_verified&&calendar.date===day&&Array.isArray(calendar?.events);
 const plan=suggestDay({day,owner:jobs.owner,events:valid?calendar.events:[],calendarVerified:valid,now});
 drawNext(plan,jobs,now);showTimeline(plan,day);upcoming(upcomingJobs,day);
 const notice=$("calendar-warning");notice.replaceChildren();
 if(!valid){
  const n=el("div",undefined,"planner-caution");
  n.append("Google Calendar could not be checked. Times shown are suggestions, not confirmed free time. ");
  n.append(makeAction("Check Calendar connection","/crm/calendar-setup/","btn"));
  notice.append(n);
 }
 const notes=$("coverage-notes");notes.replaceChildren();
 for(const warning of jobs.warnings)notes.append(el("p",warning,"muted"));
 if(!today)notes.append(el("p","Customer task source unavailable. The list may be incomplete.","planner-caution"));
 if(!agent)notes.append(el("p","Some AI task decisions could not be checked.","muted"));
 if(!mail)notes.append(el("p","Inbox decisions could not be checked.","muted"));
 if(!value(6)||!value(5))notes.append(el("p","Posting and approval work could not be completely checked.","muted"));
 if(!native)notes.append(el("p","Native team owner decisions could not be checked.","muted"));
 if(!personal)notes.append(el("p","Saved personal tasks could not be checked. Do not assume none exist.","planner-caution"));
 if(!followups)notes.append(el("p","Paused and closed customer follow-ups could not be checked. The customer work list may be incomplete.","planner-caution"));
 else if(followups.partial)notes.append(el("p","The customer re-engagement list is incomplete; open Customers to review more records.","planner-caution"));
 if(personal?.partial)notes.append(el("p","The personal task list is limited to its first 500 stored entries.","muted"));
 if(!campaigns)notes.append(el("p","Campaign renewal and scheduled research instructions could not be checked.","planner-caution"));
  if(!campaignApprovals)notes.append(el("p","Campaign outreach approval readiness could not be verified.","planner-caution"));
  if(!workRuns)notes.append(el("p","Today's manual Work production task could not be checked. Refresh Today before relying on the run reminder.","planner-caution"));
 $("planner-count").textContent=jobs.owner.length+" action"+(jobs.owner.length===1?"":"s")+" needing you · "+
  plan.scheduled.length+" timed · "+plan.overflow.length+" without a slot"+(plan.provisional?" · times provisional":"");
 $("status").textContent=plan.provisional?
  "Your tasks are shown. Suggested times may overlap appointments until Google Calendar reconnects.":
  "Your personal jobs and existing calendar commitments are shown. Nothing was booked, sent or marked done.";
 $("refresh").disabled=false;
}
$("refresh").addEventListener("click",()=>void load());
$("personal-day").value=localDay(new Date());
$("personal-time").value="09:00";
$("personal-form").addEventListener("submit",async event=>{
 event.preventDefault();const button=$("personal-form").querySelector("button[type=submit]");
 button.disabled=true;status("Adding your personal task…");
 try{
  await savePersonal({action:"create",title:$("personal-title").value.trim(),
   day:$("personal-day").value,time:$("personal-time").value,minutes:Number($("personal-minutes").value)});
  $("personal-title").value="";$("add-task").open=false;await load();status("Your personal task is now saved in your daily planner.");
 }catch(error){status(error.message||"The task was not saved.");}
 finally{button.disabled=false;}
});
void load();
