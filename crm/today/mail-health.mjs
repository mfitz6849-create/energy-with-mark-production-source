const host=document.getElementById("mail-health-alert");
const title=document.getElementById("mail-health-title");
const message=document.getElementById("mail-health-message");
async function refreshMailHealth(){
 if(!host)return;
 try{
  const r=await fetch("/api/crm/mail-health",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(!r.ok||!r.headers.get("content-type")?.includes("application/json"))throw Error("not_available");
  const data=await r.json();
  if(!data.ok)throw Error("unavailable");
  host.hidden=!data.blocked;
  if(!data.blocked)return;
  title.textContent=data.state==="lark_api_quota_exhausted"?
   "Outreach paused — Lark API allowance exhausted":"Business email needs attention";
  message.textContent=data.message||"Email syncing is currently unavailable.";
 }catch{
  host.hidden=false;
  title.textContent="Email status could not be verified";
  message.textContent="Check Business email before assuming prospecting messages have been sent.";
 }
}
void refreshMailHealth();
document.getElementById("refresh")?.addEventListener("click",()=>void refreshMailHealth());
