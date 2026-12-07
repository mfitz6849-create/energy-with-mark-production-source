import {isActionableUnlinkedMail,todayMailDedupKey} from "../communications/owner-mail-triage.mjs";
// Private owner schedule. Only read-only recommendations; never books Calendar or completes a task.
const zone="Australia/Melbourne";
export function localDay(instant=new Date()){
 const pieces=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(instant).map(x=>[x.type,x.value]));
 return pieces.year+"-"+pieces.month+"-"+pieces.day;
}
export function workdayFor(now=new Date()){
 // Today remains TODAY after 4:30pm and at weekends. Unfinished work stays visible.
 // Work scheduling itself respects normal weekday hours; the date never jumps.
 return localDay(now);
}
export function normalizedInstant(raw){
 if(typeof raw!=="string")return null;
 const text=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)?raw.replace(" ","T")+"Z":raw;
 const d=new Date(text);
 return Number.isFinite(d.getTime())?d.toISOString():null;
}
const dateAt=(day,minute)=>{
 const date=new Date(day+"T12:00:00.000Z");
 const fmt=new Intl.DateTimeFormat("en-AU",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 let guess=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),0,0);
 const target=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),Math.floor(minute/60),minute%60);
 for(let i=0;i<4;i++){
  const p=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(x=>[x.type,x.value]));
  const adjusted=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),Number(p.hour),Number(p.minute));
  guess+=target-adjusted;
 }
 return guess;
};
export function collectOwnerWork(today,agents,mail,targetDay,socialReview=null,directWork=null,socialReady=null,manualDue=null){
 const owner=[],delegated=[],upcoming=[],warnings=[];
 if(!today){warnings.push("Customer work could not be checked.");}
 if(today?.source_failures?.length)warnings.push("Parts of the customer summary could not be checked: "+today.source_failures.join(", ")+".");
 const seen=new Set();
 const grouped={social:[],prospects:[],knowledge:[]};
 function add(job,dest=owner){if(!job.id||seen.has(job.id))return;seen.add(job.id);dest.push(job)}
 const customer=[...(today?.ordered_plan?.items||[])];
 const ids=new Set(customer.map(x=>x.opportunity_id||x.id));
 for(const key of ["overdue_actions","actions_due_today","new_enquiries_today","active_opportunities"]){
  for(const row of today?.[key]?.items||[]){const id=row.opportunity_id||row.id;if(!id||ids.has(id)||isSynthetic(row))continue;ids.add(id);
   customer.push({id:row.id,opportunity_id:id,name:row.name,action:row.next_action||"Review customer enquiry",
     scheduled_at:row.next_action_at,saved_action_text:row.next_action,
     saved_action:Boolean(row.next_action&&row.next_action_at),reason:key.replaceAll("_"," ")})}
 }
 const dueLimit=targetDay+"T23:59:59.999Z";
 const isSynthetic=x=>[x?.reference,x?.name,x?.id,x?.action,x?.next_action].some(v=>/EWM-AUDIT-TEST-\d+/i.test(String(v||"")));
 for(const x of customer){
  // A generic unscheduled sales opportunity belongs in Customers, not in the personal day planner.
  if(isSynthetic(x)||x.priority==="unplanned"||(!x.scheduled_at&&x.reason==="active opportunities"))continue;
  const due=normalizedInstant(x.scheduled_at);const dueDay=due?localDay(new Date(due)):null;
  const job={id:"customer:"+String(x.opportunity_id||x.id),kind:"customer",source:"customers",
   title:String(x.action||"Review customer enquiry"),detail:String(x.name||"Customer")+" · "+String(x.reason||"Customer action"),
   href:"/crm/customers/?focus_enquiry="+encodeURIComponent(String(x.id||"")),
   due_at:due,priority:due&&new Date(due)<new Date()?0:1,minutes:30,origin:x,
   approval:"existing_customer_contact_rules"};
  if(dueDay&&dueDay>targetDay) add(job,upcoming);
  else add(job);
 }
 if(!agents){warnings.push("Specialist task sources could not be checked.");}
 const sourceState=agents?.source_state||{};
 const sourceProblems=Array.isArray(agents?.source_failures)?agents.source_failures:[];
 const ownerCriticalFailures=sourceProblems.filter(v=>!["knowledge","website"].includes(v));
 if(ownerCriticalFailures.length)warnings.push("Some business decisions could not be checked: "+ownerCriticalFailures.join(", ")+".");
 if(agents?.queue_capped)warnings.push("Some source lists are capped; open the original workspaces to see additional work.");
 for(const x of agents?.queue||[]){
  if(!x?.id||!x?.source)continue;
  const source=x.source, approval=x.approval;
  if(source==="customers"){
   if(!today)add({id:"customer-fallback:"+String(x.source_id),kind:"agent",source,
     title:x.title||"Review customer action",detail:"Customer summary unavailable. Open the original record before acting.",
     href:"/crm/customers/?focus_enquiry="+encodeURIComponent(String(x.source_id||"")),
     due_at:normalizedInstant(x.due_at),priority:1,minutes:30,approval:"existing_customer_contact_rules",origin:x});
   continue;
  }
  if(source==="mail")continue;
  const job={id:"agent:"+x.id,kind:"agent",source,title:x.title||"Review work",detail:x.detail||"",
    href:x.href?.startsWith("/crm/")||x.href?.startsWith("/learn/")?x.href:"/crm/agents/",
    due_at:normalizedInstant(x.due_at),priority:3,minutes:30,approval,origin:x};
  if(source==="assessments"){
   job.priority=1;job.minutes=45;
   if(approval==="owner_returned_report_review"||approval==="owner_draft_review"||approval==="owner_revised_report_review")add(job,delegated);
   else add(job);
  }else if(source==="social"){
   job.priority=approval==="owner_exact_content_approval"?3:4;
   job.minutes=30;job.href="/crm/social/#batch-list";
   if(approval==="owner_exact_content_approval")grouped.social.push(job);else add(job,delegated);
  }else if(source==="prospects"){
   job.priority=3;job.minutes=20;job.href="/crm/acquisition/#view=contact";
   if(approval==="owner_outreach_draft_review")grouped.prospects.push(job);
   else add(job,delegated);
  }else if(source==="knowledge"){
   // Source checks and held artwork are delegated. They are not owner jobs.
   job.priority=5;job.minutes=20;add(job,delegated);
  }else if(source==="proposals"){
   job.priority=2;job.minutes=30;
   // Provider-readback and proposed follow-ups are specialist routine work.
   // Owner decisions are only needed for an actual binding approval.
   if(approval==="provider_and_customer_readback")add(job,delegated);
   else add(job);
  }else if(source==="finance"){
   job.priority=3;job.minutes=30;job.href="/crm/performance/";
   if(approval==="owner_verified_payment_and_commission_evidence")add(job);
   else add(job,delegated);
  }else if(source==="integrations"||source==="diagnostics"){
   job.priority=source==="integrations"?2:4;job.minutes=20;
   if(source==="integrations"&&String(x.source_id).includes("calendar"))job.href="/crm/calendar-setup/";
   // The System Steward investigates failures. Only a genuine owner OAuth
   // reauthorisation requirement interrupts the owner.
   if(source==="integrations"&&/reauthorization_required|owner authorisation required/i.test(String(x.detail||"")))add(job);
   else add(job,delegated);
  }else{
   job.priority=5;job.minutes=30;add(job,delegated);
  }
 }
 // One owner decision block per workstream. Individual approvals stay in the
 // underlying workflow; this does not approve or dismiss any record.
 for(const [source,label,detail,href,priority,minutes] of [
  ["social","Review finished marketing posts","One finished post contains its video and all platform captions. Approve once or request changes.","/crm/social/#view=review",3,20],
  ["prospects","Review prepared outreach drafts","Check saved recipients and the exact emails. Nothing is sent until the separate eligibility and sending checks pass.","/crm/acquisition/#view=contact",3,30],
  ["knowledge","Review held research and creative evidence","Check the evidence and rights for the highest-priority items.","/crm/library/",5,20]
 ]){
  const group=grouped[source];
  const verifiedVideoPosts=source==="social"&&Array.isArray(socialReview?.items)?
    socialReview.items.filter(x=>x?.status==="needs_review"&&x.owner_action_available===true&&
      x.hosted===true&&x.production_preflight_complete===true).length:0;
  const finishedBatches=source==="social"&&socialReady?.verified===true&&
    Array.isArray(socialReady?.batches)?socialReady.batches.length:0;
  if(source==="social"&&!verifiedVideoPosts&&!finishedBatches){
    // Agent requests describe work; they do not prove a current finished,
    // immutable post exists. Keep those notices with the agents, not the
    // owner's approval list, until actual media and batch are verified.
    for(const notice of group)add(notice,delegated);
    continue;
  }
  // Source-only research and held creative evidence do not constitute a real
  // owner approval. Agents handle routine checks; the owner sees only an exact,
  // finished and verified Social Review package.
  if(source==="knowledge"){for(const notice of group)add(notice,delegated);continue;}
  if(source!=="social"&&!group.length)continue;
  const count=source==="social"?verifiedVideoPosts+finishedBatches:group.length;
  const note=source==="social"?
    count+" finished post"+(count===1?" is":"s are")+" verified and ready for your single approval.":
    group.length+" recorded review item"+(group.length===1?" is":"s are")+" in the source window.";
  add({id:"batch:"+source,kind:"batch",source,title:label,
    detail:detail+" "+note,
    href,due_at:null,priority,minutes,batch_count:count,approval:"review_exact_source_package",
    grouped_items:group},owner);
 }
 // Surface a Work publishing handoff only when exact approved posts and their
 // current source media have passed the live read-only readiness checks.
 // No new approval is required; preparing Work does not publish a post.
 const eligiblePostingItems=[
  ...(Array.isArray(directWork?.ready)?directWork.ready:[]),
  ...(Array.isArray(directWork?.metricool_first)?directWork.metricool_first:[])
 ];
 const pendingManualReports=Array.isArray(manualDue?.pending)?manualDue.pending:[];
 if(eligiblePostingItems.length>0||pendingManualReports.length>0){
  add({id:"social:direct-work-publishing:"+(directWork?.generated_at||new Date().toISOString()).slice(0,10),
   kind:"batch",source:"social",title:pendingManualReports.length?"Confirm a completed manual social post":"Publish the next approved social post",
   detail:pendingManualReports.length?pendingManualReports.length+" recent approved post(s) can be marked completed ONLY if the manual platform action really occurred. No new schedule is permitted from an expired time.":
    eligiblePostingItems.length+" approved post"+(eligiblePostingItems.length===1?" is":"s are")+
    " ready for a live duplicate check. Choose Metricool, Buffer, Social Champ, native or manual. No existing schedule will be moved.",
   href:"/crm/publish/",due_at:null,priority:3,minutes:20,
   approval:"existing_exact_publication_approval_no_second_approval"},owner);
 }
 if(!mail)warnings.push("Lark Inbox could not be checked.");
 if(mail){const ids=new Set((agents?.queue||[]).filter(x=>x.source==="mail").map(x=>x.source_id));
  const mailSeen=new Set();
  for(const row of mail.items||[]){if(!isActionableUnlinkedMail(row)||!ids.has(row.message_id))continue;
   const key=todayMailDedupKey(row);if(mailSeen.has(key))continue;mailSeen.add(key);
   add({id:"mail:"+row.message_id,kind:"mail",source:"mail",title:"Check an important email",
    detail:(row.subject||"No subject")+" · "+(row.from_email||"Unknown sender"),
    href:"/crm/communications/",due_at:normalizedInstant(row.received_at),
    priority:1,minutes:15,approval:"identity_and_provider_check",origin:row});
  }
 }
 const order=(a,b)=>a.priority-b.priority||((a.due_at||"~").localeCompare(b.due_at||"~"))||a.id.localeCompare(b.id);
 return {owner:owner.sort(order),delegated:delegated.sort(order),upcoming:upcoming.sort(order),
  warnings,sourceState,partial:!!(warnings.length)};
}
export function planDay({day,owner=[],events=[],calendarVerified=false,now=new Date()}){
 const valid=calendarVerified&&Array.isArray(events);
 if(!valid)return{scheduled:[],overflow:owner,commitments:[],verified:false,reason:"Calendar was not verified. Existing appointment times are unknown."};
 const start=dateAt(day,8*60+30),end=dateAt(day,16*60+30),lunchA=dateAt(day,12*60),lunchB=dateAt(day,12*60+45);
 const weekend=[0,6].includes(new Date(day+"T12:00:00Z").getUTCDay());
 const occupied=[[lunchA,lunchB]];
 const commitments=[];
 for(const x of events){
  let a=Date.parse(x.start),b=Date.parse(x.end);
  if(x.all_day){a=start;b=end;}
  if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b)return{scheduled:[],overflow:owner,commitments:[],verified:false,reason:"A Calendar time was invalid."};
  if(a<end&&b>start){a=Math.max(a,start);b=Math.min(b,end);occupied.push([a,b]);commitments.push({start:new Date(a).toISOString(),end:new Date(b).toISOString(),kind:x.category||"busy"});}
 }
 const minutes=job=>Math.max(15,Math.min(120,Math.ceil((Number(job.minutes)||30)/15)*15))*60000;
 const clashes=(a,b)=>occupied.some(([s,e])=>a<e&&b>s);
 const scheduled=[],overflow=[],general=[];
 // Owner's explicitly chosen time is respected before flexible work is fitted around it.
 for(const job of owner){
  const preferred=/^\d\d:\d\d$/.test(String(job.preferred_time||""))?job.preferred_time:null;
  if(!preferred){general.push(job);continue}
  const [hour,minute]=preferred.split(":").map(Number),at=dateAt(day,hour*60+minute),until=at+minutes(job);
  if(clashes(at,until)){overflow.push({...job,conflict:true});continue}
  scheduled.push({job,start:new Date(at).toISOString(),end:new Date(until).toISOString(),owner_chosen_time:true,deadline_at_risk:false});
  occupied.push([at,until]);
 }
 const today=localDay(now);
 let cursor=start;
 // After closing time keep the day's plan visible instead of treating all work as vanished.
 if(day===today&&now.getTime()<end&&now.getTime()>start)
  cursor=Math.ceil(now.getTime()/(15*60000))*15*60000;
 for(const job of general){
  if(weekend){overflow.push(job);continue}
  const duration=minutes(job);
  let at=cursor,placed=false;
  for(let i=0;i<100&&at+duration<=end;i++){
   const clash=occupied.find(([a,b])=>at<b&&at+duration>a);
   if(clash){at=Math.ceil(clash[1]/(15*60000))*15*60000;continue}
   scheduled.push({job,start:new Date(at).toISOString(),end:new Date(at+duration).toISOString(),
    owner_chosen_time:false,deadline_at_risk:Boolean(job.due_at&&Date.parse(job.due_at)<at+duration)});
   occupied.push([at,at+duration]);cursor=at+duration;placed=true;break;
  }
  if(!placed)overflow.push(job);
 }
 scheduled.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 return{scheduled,overflow,commitments,verified:true,
  lunch:weekend?null:{start:new Date(lunchA).toISOString(),end:new Date(lunchB).toISOString()},
  note:"Suggested work times are not Google Calendar bookings; explicitly chosen personal task times are kept where available."};
}
// Use suggested provisional slots if Calendar is offline, visibly marked so
// no customer appointment is assumed or overwritten.
export function suggestDay(args){
 const actual=planDay(args);
 if(actual.verified)return{...actual,provisional:false};
 const suggested=planDay({...args,events:[],calendarVerified:true});
 return{...suggested,verified:false,provisional:true,commitments:[],
  reason:"Calendar is unavailable. Suggested work times may overlap existing appointments."};
}
