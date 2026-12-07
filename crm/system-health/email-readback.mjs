// Owner-only readback using the existing CRM login. No email sends or writes.
const section=document.getElementById("ewm-smtp-imap-readback");
if(section){
 const status=document.getElementById("ewm-mail-readback-status");
 const details=document.getElementById("ewm-mail-readback-details");
 const refresh=document.getElementById("ewm-mail-readback-refresh");
 const copy=document.getElementById("ewm-mail-readback-copy");
 const fallback=document.getElementById("ewm-mail-readback-copy-fallback");
 const copyStatus=document.getElementById("ewm-mail-readback-copy-status");
 let report="";
 function time(value){
  const ms=Date.parse(String(value||""));
  return Number.isFinite(ms)?new Date(ms).toLocaleString("en-AU",{
   timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"
  }):"Not verified";
 }
 function line(value){
  const p=document.createElement("p");
  p.textContent=value;
  details.append(p);
 }
 function readableCount(value){
  return Number.isSafeInteger(value)&&value>=0?value:"not verified";
 }
 function summarise(data){
  const inbox=data.inbox||{},holds=data.holds||{},smtp=data.smtp_auth||{},day=data.melbourne_today||{};
  return [
   "Energy With Mark — Production email readback (owner-authenticated, read-only)",
   "Checked Melbourne: "+time(data.checked_at),
   "D1 Inbox checkpoint: "+(inbox.checkpoint||"not verified"),
   "Checkpoint recorded Melbourne: "+time(inbox.checkpoint_updated_at_utc),
   "Checkpoint age in minutes: "+(inbox.checkpoint_age_minutes??"not verified"),
   "Full Inbox backfill flag: "+(inbox.backfill_complete===true?"complete":"incomplete or unverified"),
   "Inbox messages remaining: NOT independently recorded by this report",
   "Unresolved holds: "+readableCount(holds.unresolved),
   "Missing server date holds: "+readableCount(holds.missing_date),
   "Oversize attachment holds: "+readableCount(holds.oversized),
   "Oversize headers triaged (holds remain): "+readableCount(holds.header_triaged),
   "Oversize headers unavailable (holds remain): "+readableCount(holds.header_unavailable),
   "Oversize MIME bodies fully reconciled: "+readableCount(holds.recovered_oversize),
   "Oversize MIME bodies unsupported (holds remain): "+readableCount(holds.body_unavailable),
   "Potential delivery notice headers (not confirmed): "+readableCount(holds.possible_bounce),
   "Potential opt-out headers (not confirmed): "+readableCount(holds.possible_optout),
   "Other unresolved hold reasons: "+(Array.isArray(holds.review_codes)&&holds.review_codes.length?
    holds.review_codes.map(row=>String(row.reason).slice(0,80)+" = "+readableCount(row.count)).join("; "):
    "none recorded"),
   "Other holds: "+readableCount(holds.other),
   "Successfully resolved holds: "+readableCount(holds.resolved),
   "Latest IMAP scheduled run: "+(data.last_imap_run?.status||"not yet recorded"),
   "Latest IMAP run recorded Melbourne: "+time(data.last_imap_run?.recorded_at_utc),
   "SMTP TLS authentication: "+(smtp.confirmed===true?"previously confirmed":"not verified"),
   "SMTP DATA internal test delivery: NOT verified by this report",
   "Melbourne day accepted by provider (not delivered): "+readableCount(day.provider_accepted_not_delivered),
   "Melbourne day sending: "+readableCount(day.sending),
   "Melbourne day uncertain: "+readableCount(day.uncertain),
   "Production sender release flags: NOT visible to Pages readback; verify separately",
   "IMAP ready by D1 evidence only: "+(data.inbound_ready===true?"yes":"no"),
   "No mailbox operations, sends or database writes were performed by this readback."
  ].join("\n");
 }
 async function update(){
  refresh.disabled=true;copy.disabled=true;report="";
  fallback.hidden=true;copyStatus.textContent="";
  status.textContent="Reading Production D1 with your existing CRM access…";
  details.replaceChildren();
  try{
   const response=await fetch("/api/crm/smtp-imap-readback",{
    method:"GET",credentials:"same-origin",cache:"no-store",
    headers:{accept:"application/json"},redirect:"manual",
    signal:AbortSignal.timeout(12000)
   });
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Sign into the existing CRM to view email status.");
   const data=await response.json();
   if(!response.ok||data.ok!==true||data.schema!=="ewm-owner-mail-readback-v1")
    throw Error(data.error||"Production readback is not verified.");
   report=summarise(data);
   const inbox=data.inbox||{},holds=data.holds||{};
   const blocked=!data.inbound_ready;
   status.textContent=(blocked?"Inbound reconciliation is incomplete. ":"D1 shows no outstanding Inbox holds. ")+
    "Checkpoint "+(inbox.checkpoint||"unknown")+" · "+readableCount(holds.unresolved)+
    " unresolved holds · checked "+time(data.checked_at)+". No emails sent by this check.";
   for(const row of report.split("\n").slice(2))line(row);
   copy.disabled=false;
  }catch(error){
   status.textContent=error?.message||"Production email status could not be verified.";
   line("No sending readiness is inferred. Existing records were not changed.");
  }finally{refresh.disabled=false;}
 }
 refresh.addEventListener("click",()=>void update());
 copy.addEventListener("click",async()=>{
  if(!report)return;
  try{
   if(!navigator.clipboard?.writeText)throw Error("clipboard_unavailable");
   await navigator.clipboard.writeText(report);
   copyStatus.textContent="Report copied. Paste it into your existing ChatGPT conversation to continue the repair.";
  }catch{
   fallback.hidden=false;fallback.value=report;fallback.focus();fallback.select();
   copyStatus.textContent="Your browser blocked clipboard access. The report is selected below; use Ctrl+C, then paste it into ChatGPT.";
  }
 });
 void update();
}
