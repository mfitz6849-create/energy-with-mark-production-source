// One owner decision on the exact customer record. The CRM, not ChatGPT reminders,
// owns the follow-up date and its Today re-engagement job.
const $=id=>document.getElementById(id);
const labels={active:"Active",follow_up_later:"Follow up later",closed:"Closed",do_not_contact:"Do not contact"};
let current=null,customerId=null,refresh=async()=>{};
const text=(id,value)=>{$(id).textContent=value};
const fmtDay=day=>{
 if(!/^\d{4}-\d\d-\d\d$/.test(String(day||"")))return "Date not set";
 return new Date(day+"T12:00:00Z").toLocaleDateString("en-AU",{
  day:"numeric",month:"long",year:"numeric",timeZone:"Australia/Melbourne"
 });
};
async function request(url,body){
 const res=await fetch(url,{method:body?"POST":"GET",credentials:"same-origin",
  cache:"no-store",headers:{accept:"application/json",...(body?{"content-type":"application/json"}:{})},
  ...(body?{body:JSON.stringify(body)}:{})});
 if(res.redirected||!res.headers.get("content-type")?.includes("application/json"))
  throw Error("Sign in to the CRM to change this customer.");
 const result=await res.json().catch(()=>({}));
 if(!res.ok||!result.ok)throw Error(result.error||"The customer status was not saved.");
 return result;
}
function updateDateRow(){
 const checked=$("customer-lifecycle-form").querySelector('input[name="reason"]:checked');
 const later=checked?.value==="follow_up_later";
 $("customer-followup-date-row").hidden=!later;
 $("customer-followup-date").required=later;
 if(later){
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"});
  const parts=Object.fromEntries(today.formatToParts(new Date()).map(x=>[x.type,x.value]));
  $("customer-followup-date").min=parts.year+"-"+parts.month+"-"+parts.day;
 }
}
function render(lifecycle){
 current=lifecycle;
 const state=lifecycle?.status||"unverified",label=labels[state]||"Status not verified";
 const hold=state==="do_not_contact";
 const next=state==="follow_up_later"&&lifecycle.followup_day?
  "Follow-up scheduled for "+fmtDay(lifecycle.followup_day)+
   (lifecycle.agreed_day!==lifecycle.followup_day?
    " (moved from the agreed weekend date to the next workday).":".")+
   " It will appear on Today when due. No message will be sent automatically.":
  state==="closed"?"The customer is kept in your records and can be reopened later.":
  hold?"No follow-up will be created. Contact restrictions remain in force after reopening.":
  state==="active"?"This customer is in active records.":"Status cannot be verified. No decision can be saved.";
 text("customer-lifecycle-current",label+(lifecycle?.reason_label?" — "+lifecycle.reason_label:""));
 text("customer-lifecycle-next",next);
 $("customer-lifecycle-toggle").hidden=!(state==="active"||state==="follow_up_later");
 $("customer-lifecycle-toggle").textContent=state==="follow_up_later"?
  "Change follow-up or close customer":"Close or pause customer";
 $("customer-reopen").hidden=!(["closed","follow_up_later","do_not_contact"].includes(state));
 $("customer-lifecycle-form").hidden=true;
 $("customer-lifecycle-result").textContent="";
}
export async function loadCustomerLifecycle(id){
 customerId=id;
 $("customer-lifecycle-toggle").hidden=true;
 $("customer-reopen").hidden=true;
 text("customer-lifecycle-current","Checking customer status…");
 try{
  const result=await request("/api/crm/customer-lifecycle?customer_id="+encodeURIComponent(id));
  if(customerId===id)render(result.lifecycle);
 }catch(err){
  if(customerId===id){current=null;text("customer-lifecycle-current","Not verified: "+(err.message||"Status unavailable"));
   text("customer-lifecycle-next","Customer status controls are unavailable. Existing records were not changed.");}
 }
}
async function save(body,button){
 button.disabled=true;text("customer-lifecycle-result","Saving and checking the customer record…");
 try{
  await request("/api/crm/customer-lifecycle",{
   customer_id:customerId,expected_event_id:current?.event_id||"",...body
  });
  await refresh();
  text("record-status",body.action==="reopen"?
   "Customer reopened. Existing contact restrictions remain in place.":
   "Customer decision saved. Future follow-up will appear on Today when due.");
 }catch(err){
  text("customer-lifecycle-result",err.message||"Could not save the customer decision.");
 }finally{button.disabled=false;}
}
export function initCustomerLifecycle(onRefresh){
 refresh=onRefresh;
 $("customer-lifecycle-toggle").addEventListener("click",()=>{
  if(!["active","follow_up_later"].includes(current?.status))return;
  const form=$("customer-lifecycle-form");
  form.hidden=!form.hidden;
  if(!form.hidden){
   form.reset();
   if(current?.status==="follow_up_later"){
    $("customer-followup-date").value=current.agreed_day||current.followup_day||"";
    $("customer-lifecycle-note").value=current.note||"";
   }
   updateDateRow();text("customer-lifecycle-result","");
  }
 });
 $("customer-lifecycle-cancel").addEventListener("click",()=>{
  $("customer-lifecycle-form").hidden=true;
  text("customer-lifecycle-result","");
 });
 $("customer-lifecycle-form").addEventListener("change",updateDateRow);
 $("customer-lifecycle-form").addEventListener("submit",event=>{
  event.preventDefault();if(!current||!["active","follow_up_later"].includes(current.status))return;
  const form=$("customer-lifecycle-form"),data=new FormData(form);
  const reason=data.get("reason");
  const followup_day=reason==="follow_up_later"?String(data.get("followup_day")||""):null;
  void save({action:"close",reason,followup_day,note:String(data.get("note")||"")},
   $("customer-lifecycle-save"));
 });
 $("customer-reopen").addEventListener("click",()=>{
  if(!current||current.status==="active")return;
  void save({action:"reopen"},$("customer-reopen"));
 });
}
