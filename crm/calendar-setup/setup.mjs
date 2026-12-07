const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x};
const link=(label,href,cls="btn")=>{const a=el("a",label,cls);a.href=href;return a};
const callback="https://energywithmark.com.au/api/crm/calendar/callback";
$("callback").textContent=callback;
$("copy-callback").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(callback);$("state").textContent="Callback address copied."}catch{$("state").textContent="Select the displayed address and copy it."}});
const results={
 connected:"Your Calendar is authorised on record. Check a real busy-time response below.",
 authorization_denied:"Google authorisation was cancelled. No account was changed.",
 token_exchange_failed:"Google could not complete the connection. Check the authorised callback and OAuth client.",
 required_scope_missing:"The necessary Calendar permissions were not granted.",
 calendar_account_mismatch:"The selected Google account does not match the approved business Calendar account.",
 connection_failed:"Calendar authorisation could not be saved. The business Calendar is unchanged.",
 not_configured:"Calendar settings are incomplete; see the missing names below."
};
const outcome=new URLSearchParams(location.search).get("calendar");
async function checkCalendar(){
 $("refresh").disabled=true;
 const state=$("state"),checks=$("checks"),action=$("action"),identity=$("approved-account");
 checks.replaceChildren();action.replaceChildren();identity.replaceChildren();
 state.textContent=outcome&&results[outcome]?results[outcome]:"Checking Calendar settings…";
 try{
 const response=await fetch("/api/crm/calendar/status",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 const info=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(info.error||"Connection status unavailable.");
 const fields=[["client_id","Google client ID"],["client_secret","Google client secret"],["token_key","Private token encryption key"],["allowed_email","Approved Google account"]];
 for(const [key,label] of fields){
  const present=Boolean(info.fields_present?.[key]);
  const p=el("p",(present?"✓ Set — ":"Needs setup — ")+label,"muted");
  checks.append(p);
 }
 const selected=info.approved_account;
 identity.append(el("p",selected?"Approved account: "+selected:"Approved Google account: not configured.","muted"));
 if(!info.configured){
  state.textContent="Calendar configuration is incomplete.";
  action.append(el("p","The business system needs these setting names in Cloudflare Pages Production:","muted"));
  const list=el("ul");
  for(const name of info.missing_names||[])list.append(el("li",name));
  action.append(list);
  action.append(el("p","If those settings already exist under old Control Centre names, the updated system will recognise them. If they are missing entirely, add them in Cloudflare Production using the existing Google Cloud client values. Do not create another Google Calendar.","muted"));
 }else{
  if(info.connected)state.textContent="Calendar is authorised on record. A real provider check is still needed.";
  else state.textContent="Calendar settings are available. Google sign-in is the next step.";
  action.append(el("p","Sign in using only the approved account shown above. You must approve Google's permission screen yourself.","muted"));
  action.append(link(info.connected?"Reconnect Calendar":"Connect Google Calendar","/api/crm/calendar/connect","btn primary"));
  const test=el("button","Check live Calendar now");test.type="button";
  const testStatus=el("p","","muted");testStatus.setAttribute("role","status");
  test.addEventListener("click",async()=>{
   test.disabled=true;testStatus.textContent="Checking actual Google busy times…";
   try{
    const response=await fetch("/api/crm/calendar/events",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
    const report=await response.json().catch(()=>({}));
    if(!response.ok||report.source_verified!==true)throw Error(report.error||"Google did not confirm Calendar availability.");
    testStatus.textContent="Live Google Calendar availability verified for "+report.date+". No appointments were changed.";
   }catch(error){testStatus.textContent="Live Calendar check unsuccessful: "+error.message}
   test.disabled=false;
  });action.append(test,testStatus);
 }
 }catch(error){
  state.textContent="Calendar check unavailable: "+error.message;
  action.append(el("p","No connection settings or appointments were changed.","notice"));
 }
 $("refresh").disabled=false;
}
$("refresh").addEventListener("click",checkCalendar);
void checkCalendar();