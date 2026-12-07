import {melbourneLocalInstant} from "../daily-plan-policy.mjs";
function recordDone(box,item){
 if(!item.saved_action||!item.saved_action_text||!item.scheduled_at)return;
 const details=make("details");details.append(make("summary","Record done here"));
 const form=make("form","","form");
 const outcome=make("textarea");outcome.required=true;outcome.minLength=3;outcome.maxLength=1000;outcome.rows=2;
 const next=make("input");next.required=true;next.maxLength=240;
 const due=make("input");due.type="datetime-local";due.required=true;
 function field(title,control){const label=make("label",title);label.append(control);return label}
 const save=make("button","Record done and next step","primary");save.type="submit";
 const feedback=make("p","","muted");feedback.setAttribute("role","status");
 form.append(field("What happened?",outcome),field("Next customer step",next),field("When is that due? (Melbourne time)",due),save,feedback);
 const requestId=crypto.randomUUID();
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const match=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(due.value);
  const instant=match?melbourneLocalInstant(match[1],Number(match[2]),Number(match[3])):null;
  if(!instant){feedback.textContent="Choose a valid Melbourne date and time.";return}
  save.disabled=true;feedback.textContent="Saving result…";
  try{
   const response=await fetch("/api/crm/enquiries",{method:"PATCH",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({enquiry_id:item.id,complete_action:true,completed_action:item.saved_action_text,completed_due_at:item.scheduled_at,completion_summary:outcome.value.trim(),next_action:next.value.trim(),next_action_at:instant,request_id:requestId})});
   const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||"Could not save");
   feedback.textContent="Recorded in CRM. No customer message sent.";await load();
  }catch(error){feedback.textContent=error.message;save.disabled=false}
 });
 details.append(form);box.append(details);
}
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text||"";if(cls)n.className=cls;return n};
const link=(label,url)=>{const a=make("a",label,"btn");a.href=url;return a};
async function get(path){const r=await fetch(path,{credentials:"same-origin",cache:"no-store"});const x=await r.json().catch(()=>({}));if(!r.ok)throw Error(x.error||"Records unavailable");return x}
async function post(path,payload){const r=await fetch(path,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});const x=await r.json().catch(()=>({}));if(!r.ok)throw Error(x.error||"Could not save decision");return x}
function when(value){if(!value)return "No confirmed due time";const d=new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)?value.replace(" ","T")+"Z":value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",weekday:"short",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}).format(d):"Review the original due date"}
function action(host,title,detail,where,url){const box=make("article","","task");box.append(make("strong",title),make("p",detail,"muted"),make("p",where,"muted"));const buttons=make("div","","actions");buttons.append(link("Open job",url));box.append(buttons);host.append(box);return {box,buttons}}
async function changeMail(id,decision,button){button.disabled=true;try{await post("/api/crm/communications/review-decision",{message_id:id,decision});await load();}catch(e){$("status").textContent=e.message;button.disabled=false}}
function renderMails(agents,mail){const pending=$("email-jobs"),dismissed=$("dismissed-jobs"),setup=$("setup-controls");pending.replaceChildren();dismissed.replaceChildren();setup.replaceChildren();
if(!mail.review_controls_ready){const p=make("p","One-time setup is needed to save dismissal decisions permanently.","notice");const b=make("button","Enable task decisions","primary");b.addEventListener("click",async()=>{b.disabled=true;try{await post("/api/crm/communications/review-setup",{confirmation:"ENABLE SAVED EMAIL REVIEW DECISIONS"});await load()}catch(e){$("status").textContent=e.message;b.disabled=false}});setup.append(p,b)}
const ids=new Set((agents.queue||[]).filter(x=>x.source==="mail").map(x=>x.source_id));let shown=0;
for(const item of mail.items||[]){if(item.folder_id==="SENT"||item.enquiry_id)continue;const id=item.message_id,was=item.review_decision==="not_required";if(!was&&!ids.has(id))continue;
const target=was?dismissed:pending;const a=action(target,item.subject||"Email to review",(item.from_email||"Unknown sender")+" · received "+when(item.received_at),was?"Marked not required":"Unlinked Inbox item","/crm/communications/");
const b=make("button",was?"Restore review":"Not required");b.disabled=!mail.review_controls_ready;b.addEventListener("click",()=>changeMail(id,was?"reopened":"not_required",b));a.buttons.append(b);shown++;
}if(!pending.children.length)pending.append(make("p","No unlinked email reviews in the latest saved Inbox window.","muted"));
if(!dismissed.children.length)dismissed.append(make("p","No dismissed reviews in the latest Inbox window.","muted"));
}
async function load(){$("status").textContent="Reading your saved work…";const [a,b,c,d]=await Promise.allSettled([get("/api/crm/today-summary"),get("/api/crm/agent-operations"),get("/api/crm/communications/messages?folder=INBOX"),get("/api/crm/calendar/events")]);
const host=$("customer-jobs");host.replaceChildren();if(a.status==="fulfilled"){const items=[...(a.value.ordered_plan?.items||[])];
const seen=new Set(items.map(x=>x.opportunity_id||x.id));
for(const group of [{key:"overdue_actions",reason:"Overdue customer commitment"},{key:"actions_due_today",reason:"Due today"},{key:"new_enquiries_today",reason:"New enquiry"}]){
 for(const x of a.value[group.key]?.items||[]){const id=x.opportunity_id||x.id;if(!id||seen.has(id))continue;seen.add(id);
 items.push({id:x.id,opportunity_id:x.opportunity_id,name:x.name,reason:group.reason,action:x.next_action||"Review the enquiry",scheduled_at:x.next_action_at,saved_action:Boolean(x.next_action&&x.next_action_at),saved_action_text:x.next_action});}}
for(const x of items){const job=action(host,x.action||"Review customer",x.name+" · "+x.reason,"When: "+when(x.scheduled_at),"/crm/customers/?focus_enquiry="+encodeURIComponent(x.id));recordDone(job.box,x)}if(!items.length)host.append(make("p","No customer jobs in the verified priority list.","muted"));if(a.value.ordered_plan?.capped)host.append(make("p","There are further customer jobs. Open Customers to see the full queue.","notice"));}
else host.append(make("p","Customer work unavailable — do not assume the queue is empty.","notice"));
const specialists=$("specialist-jobs");specialists.replaceChildren();if(b.status==="fulfilled"){for(const x of b.value.queue||[]){if(!["assessments","proposals","finance","social"].includes(x.source))continue;action(specialists,x.title,x.detail,"When: "+when(x.due_at),x.href||"/crm/agents/")}if(!specialists.children.length)specialists.append(make("p","No additional specialist decisions were identified in the checked queue.","muted"));}
else specialists.append(make("p","Agent priorities unavailable.","notice"));
if(b.status==="fulfilled"&&c.status==="fulfilled")renderMails(b.value,c.value);else $("email-jobs").textContent="Email reviews could not be checked.";
const appts=$("appointments");appts.replaceChildren();
if(d.status==="fulfilled"&&Array.isArray(d.value.events)&&d.value.source_verified===true){
 const verified=d.value;
 if(verified.mode==="busy_only")appts.append(make("p","Google Calendar busy times checked. Appointment details are not available in this connection.","muted"));
 if(!verified.events.length)appts.append(make("p","Google Calendar checked: no busy times or blocked periods were returned for today.","muted"));
 for(const event of verified.events){
  const kind=event.category==="confirmed_consultation"?"Confirmed consultation":event.category==="owner_absence"?"Unavailable / blocked time":"Busy commitment";
  appts.append(make("p",(event.all_day?"All day":when(event.start)+" to "+when(event.end))+" · "+kind,"muted"));
 }
}else{
 const code=d.status==="rejected"?String(d.reason?.message||"calendar_events_unavailable"):"calendar_events_unavailable";
 const messages={
  calendar_not_connected:"Your business system has not connected Google Calendar yet.",
  reauthorization_required:"Google Calendar needs to be reconnected.",
  calendar_read_scope_missing:"Google Calendar needs permission to read busy times.",
  calendar_owner_mismatch:"The connected Google account does not match the approved business Calendar account.",
  calendar_not_configured:"Google Calendar has not been fully set up in the business system.",
  calendar_events_unavailable:"Today's Google Calendar details could not be checked.",
  calendar_events_truncated:"There are too many events to confirm a complete day.",
  private_blocks_truncated:"Saved unavailable times could not all be checked."
 };
 appts.append(make("p",messages[code]||"Calendar could not be checked. Your appointments have not been changed.","notice"));
 appts.append(make("p","Until this is resolved, do not treat the day as free.","muted"));
 const buttons=make("div","","actions");
 if(code==="calendar_not_configured")buttons.append(link("Open system management","/crm/release/"));
 else if(code==="Owner access required.")buttons.append(link("Open business sign-in","/crm/setup/"));
 else buttons.append(link("Connect or reconnect Google Calendar","/api/crm/calendar/connect"));
 const retry=make("button","Try Calendar again");retry.addEventListener("click",()=>void load());buttons.append(retry);
 buttons.append(link("Open Google Calendar","https://calendar.google.com/calendar/u/0/r/day"));
 appts.append(buttons);
}
$("status").textContent=a.status!=="fulfilled"||b.status!=="fulfilled"||c.status!=="fulfilled"
 ?"Some customer or email records were unavailable. Check the relevant workspace before acting."
 :d.status==="fulfilled"?"Customer work and Calendar information updated. Nothing was sent or changed."
 :"Customer work loaded, but Google Calendar still needs attention."; }
$("refresh")?.addEventListener("click",()=>void load());void load();