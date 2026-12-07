// Owner-only manual Lark webmail fallback. Never calls a send API.
const $=id=>document.getElementById(id);
const status=$("webmail-backup-status");
const item=$("webmail-backup-item");
let active=null, reserved=false, pending=false;
async function request(body){
 const options={credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}};
 if(body){options.method="POST";options.headers["content-type"]="application/json";options.body=JSON.stringify(body);}
 const r=await fetch("/api/crm/manual-webmail-outreach",options);
 if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))
  throw Error("Sign into the owner CRM before using the backup.");
 const data=await r.json().catch(()=>({}));
 if(!r.ok||!data.ok)throw Error(data.error||data.status||"CRM verification failed.");
 return data;
}
function render(data){
 reserved=!!data.reserved;active=data.reserved||data.candidate||null;
 const usage=data.usage||{};
 $("webmail-backup-usage").textContent=usage.warmup?
  "Today (Melbourne time) send attempts: "+Number(usage.used||0)+" of "+Number(usage.warmup.cap||20)+
  " allowed; resets at midnight Melbourne time. Today's reservations, uncertain sends and verified sends count toward this limit.":
  "Send allowance not yet available.";
 item.hidden=!active;
 $("webmail-checked-inbox").checked=false;
 $("webmail-observed-sent").checked=false;
 if(active){
  $("webmail-backup-org").textContent=active.organization||"Business";
  $("webmail-backup-campaign").textContent=active.campaign||"Approved outreach";
  $("webmail-backup-recipient").value=active.recipient||"";
  $("webmail-backup-subject").value=active.subject||"";
  $("webmail-backup-body").value=active.body_for_lark||"";
  $("webmail-original-body").value=active.body||"";
  $("webmail-copy-body").disabled=!active.body_for_lark;
  $("webmail-backup-reserve").hidden=reserved;
  $("webmail-backup-confirm").hidden=!reserved;
 }else{
  $("webmail-backup-reserve").hidden=true;
  $("webmail-backup-confirm").hidden=true;
 }
 status.textContent=reserved?"One message is reserved. Check Lark Sent and finish its record before another reservation.":
  active?"One approved CRM draft is available. Review current Inbox and Sent before reserving.":
  data.status==="outside_send_window"?"Backup sends operate weekdays, 9:00 am–5:00 pm Melbourne time.":
  (data.status==="melbourne_daily_cap"||data.status==="rolling_daily_cap")?"Today's Melbourne-time warm-up limit reached. More attempts are allowed from 9 am next business day.":
  "No currently eligible email is available. Existing CRM checks remain unchanged.";
}
async function refresh(){
 if(pending)return;
 status.textContent="Checking CRM draft approvals, campaign allocation and sending limit…";
 try{render(await request());}
 catch(e){item.hidden=true;active=null;status.textContent=e.message||"Backup unavailable.";}
}
async function write(action){
 if(pending||!active)return;
 if(action==="reserve"&&!$("webmail-checked-inbox").checked){
  status.textContent="First check the live Lark Inbox and Sent folders, then tick the confirmation.";return;
 }
 if(action==="sent"&&!reserved)return;
 if(action==="sent"&&!$("webmail-observed-sent").checked){
  status.textContent="Do not mark as sent until you have verified the exact recipient and subject in Lark Sent.";return;
 }
 if(action==="uncertain"&&!reserved)return;
 pending=true;
 for(const button of ["webmail-reserve","webmail-confirm-sent","webmail-uncertain"])$(button).disabled=true;
 status.textContent=action==="reserve"?"Reserving the approved draft in CRM…":"Recording the outcome without resending…";
 try{
  const data=await request({action,id:active.id,confirmed:true,
   checked_live_mail:action==="reserve"&&$("webmail-checked-inbox").checked,
   observed_sent_folder:action==="sent"&&$("webmail-observed-sent").checked,
   native_signature_portrait_confirmed:action==="sent"&&$("webmail-observed-sent").checked,
   recipient:active.recipient,subject:active.subject});
  status.textContent=action==="reserve"?
   "Reserved in CRM. Copy the exact recipient, subject and approved body. Send using Lark webmail only, then check the Sent folder.":
   action==="sent"?"Sent confirmation recorded as owner-observed, not API-verified.":
   "Outcome uncertain. The draft is held to prevent duplicate sends.";
  pending=false;
  await refresh();
 }catch(e){status.textContent=e.message||"No change confirmed. Check the current record.";pending=false;}
 finally{
  for(const button of ["webmail-reserve","webmail-confirm-sent","webmail-uncertain"])$(button).disabled=false;
 }
}
async function copy(id){
 if(!active)return;
 const element=$(id),value=element.value;
 try{
  if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(value);
  else{element.focus();element.select();if(!document.execCommand("copy"))throw Error("Clipboard unavailable");}
  status.textContent="Copied "+(id.endsWith("body")?"approved message without duplicate signature — paste ABOVE the existing portrait signature":id.endsWith("subject")?"subject":"recipient")+".";
 }catch{status.textContent="Clipboard unavailable: select the field and copy manually.";}
}
$("webmail-refresh")?.addEventListener("click",()=>void refresh());
$("webmail-reserve")?.addEventListener("click",()=>void write("reserve"));
$("webmail-confirm-sent")?.addEventListener("click",()=>void write("sent"));
$("webmail-uncertain")?.addEventListener("click",()=>void write("uncertain"));
$("webmail-copy-recipient")?.addEventListener("click",()=>void copy("webmail-backup-recipient"));
$("webmail-copy-subject")?.addEventListener("click",()=>void copy("webmail-backup-subject"));
$("webmail-copy-body")?.addEventListener("click",()=>void copy("webmail-backup-body"));
void refresh();
