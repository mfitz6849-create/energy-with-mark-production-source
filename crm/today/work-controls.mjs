import {isActionableUnlinkedMail,todayMailDedupKey} from "../communications/owner-mail-triage.mjs";
import {melbourneLocalInstant} from "../daily-plan-policy.mjs";
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x};
const api=async(path,body)=>{
 const r=await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||"Unable to save. The original work is unchanged.");return d;
};
export function attachCustomerCompletion(parent,job,onSaved){
 const x=job.origin;if(!x?.saved_action||!x.saved_action_text||!x.scheduled_at||!x.id||job.kind!=="customer")return;
 const outer=el("details");outer.className="job-update";outer.append(el("summary","Record completed work"));
 const form=el("form",undefined,"form"),summary=el("textarea"),next=el("input"),date=el("input");
 summary.maxLength=1000;summary.minLength=3;summary.rows=2;summary.required=true;
 next.maxLength=240;next.required=true;
 date.type="datetime-local";date.required=true;
 const field=(label,control)=>{const f=el("label",label);f.append(control);return f};
 const submit=el("button","Save outcome and next step","primary");submit.type="submit";
 const status=el("p","", "muted");status.setAttribute("role","status");
 form.append(field("What happened?",summary),field("What is the next customer action?",next),
 field("When is it due? (Melbourne time)",date),submit,status);
 const reference=crypto.randomUUID();
 form.addEventListener("submit",async ev=>{
  ev.preventDefault();
  const m=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(date.value);
  const instant=m?melbourneLocalInstant(m[1],Number(m[2]),Number(m[3])):null;
  if(!instant){status.textContent="Choose a valid Melbourne date and time.";return}
  submit.disabled=true;status.textContent="Recording outcome…";
  try{await fetch("/api/crm/enquiries",{
   method:"PATCH",credentials:"same-origin",cache:"no-store",
   headers:{"content-type":"application/json",accept:"application/json"},
   body:JSON.stringify({enquiry_id:x.id,complete_action:true,
    completed_action:x.saved_action_text,completed_due_at:x.scheduled_at,
    completion_summary:summary.value.trim(),next_action:next.value.trim(),
    next_action_at:instant,request_id:reference})
  }).then(async r=>{const result=await r.json().catch(()=>({}));if(!r.ok)throw Error(result.error||"Customer result not saved")});
   status.textContent="Recorded in the customer record; no email was sent.";await onSaved();
  }catch(error){status.textContent=error.message;submit.disabled=false}
 });
 outer.append(form);parent.append(outer);
}
export function renderMailDecisions(mail,agents,onSaved){
 const pending=document.getElementById("email-jobs"),dismissed=document.getElementById("dismissed-jobs"),setup=document.getElementById("setup-controls");
 pending.replaceChildren();dismissed.replaceChildren();setup.replaceChildren();
 if(!mail){pending.append(el("p","Inbox is unavailable. No email has been dismissed.","notice"));return {pending:0,dismissed:0,available:false}}
 if(!mail.review_controls_ready){
  const bar=el("p","To save your No review needed decisions, enable this once. Original emails will not be deleted.","notice");
  const btn=el("button","Enable one-click email decisions","primary");btn.type="button";
  const feedback=el("p","","muted");
  btn.addEventListener("click",async()=>{
   btn.disabled=true;feedback.textContent="Enabling saved decisions…";
   try{await api("/api/crm/communications/review-setup",{confirmation:"ENABLE SAVED EMAIL REVIEW DECISIONS"});await onSaved();}
   catch(err){feedback.textContent=err.message;btn.disabled=false}
  });setup.append(bar,btn,feedback);
 }
 const list=Array.isArray(mail.items)?mail.items:[];
 const agentIds=new Set((agents?.queue||[]).filter(x=>x.source==="mail").map(x=>x.source_id));
 let open=0,closed=0;const seen=new Set();
 for(const row of list){
  if(!row?.message_id||row.enquiry_id)continue;
  const was=row.review_decision==="not_required";
  if(!was&&(!isActionableUnlinkedMail(row)||(agents&&!agentIds.has(row.message_id))))continue;
  const key=todayMailDedupKey(row);if(seen.has(key))continue;seen.add(key);
  const container=was?dismissed:pending,article=el("article",undefined,"task");
  const subject=el("strong",row.subject||"Email without subject");
  const sender=el("p",row.from_email||"Unknown sender","muted");
  const actions=el("div",undefined,"actions");
  const openLink=el("a","Open this email job","btn");openLink.href="/crm/work/?job="+encodeURIComponent("mail:"+row.message_id);
  const decision=el("button",was?"Restore review":"No review needed");
  decision.type="button";decision.className=was?"btn":"btn primary";decision.disabled=!mail.review_controls_ready;
  const feedback=el("span","","muted");feedback.setAttribute("role","status");
  decision.addEventListener("click",async()=>{
   decision.disabled=true;feedback.textContent="Saving…";
   try{await api("/api/crm/communications/review-decision",{message_id:row.message_id,decision:was?"reopened":"not_required"});await onSaved();}
   catch(err){feedback.textContent=err.message;decision.disabled=false}
  });
  // Show the one-click dismissal directly on Today. Dismissed messages remain restorable in the collapsed archive.
  actions.append(decision,openLink,feedback);
  article.append(subject,sender,actions);container.append(article);
  if(was)closed++;else open++;
 }
 if(!open)pending.append(el("p","No outstanding important email decisions in the saved Inbox window. Review Priority Inbox for normal correspondence.","muted"));
 if(!closed)dismissed.append(el("p","No dismissed messages in this saved Inbox window.","muted"));
 const n=el("p","This list includes only the latest 20 saved Inbox messages. Older mail remains in Lark.","muted");setup.append(n);
 return {pending:open,dismissed:closed,available:true};
}
