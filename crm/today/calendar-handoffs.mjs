// One business system: read the native CRM calendar; never link to a second planner.
const host=document.getElementById("monthly-content-handoffs");
const status=document.getElementById("monthly-content-status");
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x;};
const label=(day)=>{const d=new Date(day+"T12:00:00Z");return new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",day:"numeric",month:"short"}).format(d);};
async function load(){
 if(!host)return;
 try{
  const r=await fetch("/api/crm/production-calendar",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  const data=await r.json().catch(()=>({}));if(!r.ok||!data.ok)throw Error(data.error||"Calendar unavailable");
  host.replaceChildren();
  const main=el("article",undefined,"task");
  main.append(el("strong","30-day social and video plan"),
   el("p",label(data.period.start)+"–"+label(data.period.end)+" · "+data.summary.planned_placements+
    " proposed placements · "+data.summary.platform_surfaces+" platform surfaces.","muted"));
  const d=data.next_weekly_job;
  if(d){
   main.append(el("p","Next production batch: "+label(d.start)+"–"+label(d.end)+
    " · "+d.count+" proposed items. Existing hourly production agents prepare the finished material. No extra task or copy-and-paste is required.","muted"));
  }else main.append(el("p","No weekly preparation is due. The ongoing production and approval work stays in its existing queues.","muted"));
  main.append(el("p","Next calendar will be generated "+label(data.period.next_due)+
   " through the existing Cloudflare schedule. Planned does not mean approved, scheduled or published.","muted small"));
  const a=el("a","Open my content calendar","btn primary");a.href="/crm/content-plan/";main.append(a);
  host.append(main);
  status.textContent="Live CRM calendar checked. All work stays within Energy With Mark.";
 }catch(e){
  status.textContent="Calendar could not be checked: "+(e.message||"unknown error")+". Existing scheduled posts are unchanged.";
  host.replaceChildren();
  const a=el("a","Open content calendar","btn");a.href="/crm/content-plan/";host.append(a);
 }
}
load();
