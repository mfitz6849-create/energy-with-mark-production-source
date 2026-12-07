// One native calendar: editorial ideas provide themes; five weekly production jobs drive owner action.
const $=id=>document.getElementById(id);
const element=(tag,content,cls)=>{const e=document.createElement(tag);if(content!==undefined)e.textContent=String(content);if(cls)e.className=cls;return e;};
const anchor=(title,href,cls="btn")=>{const a=element("a",title,cls);a.href=href;return a;};
const dayText=day=>new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(new Date(day+"T12:00:00Z"));
const status=message=>{$("content-plan-status").textContent=message;};
async function get(url){
 const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))throw Error("Sign in to CRM.");
 const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw Error(d.error||"Calendar unavailable");return d;
}
function renderSummary(calendar,manual){
 const host=$("content-plan-summary");host.replaceChildren();
 const jobs=manual.jobs;
 host.append(element("strong",dayText(calendar.period.start)+" to "+dayText(calendar.period.end)),
 element("p",jobs.length+" production jobs planned in this period: "+jobs.filter(j=>j.kind==="social").length+
  " social and "+jobs.filter(j=>j.kind==="video").length+" video. Each produces one finished media package and separate native-platform copy.","muted"),
 element("p","Facebook, Instagram and LinkedIn are included for social graphics. Video jobs also cover YouTube Shorts and TikTok. All dates and times are in Melbourne time.","muted"),
 element("p","The CRM rotates energy-advice topics and recommends platform-appropriate formats and posting windows at least seven days after production. It will not claim the best-performing time until reliable platform engagement data supports it.","muted"),
 element("p","The next 30-day editorial calendar is generated seven days before the current cycle ends. Existing schedules and provider receipts are kept unchanged.","muted"));
}
function renderNext(manual){
 const host=$("content-plan-next");host.replaceChildren();
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const item=manual.jobs.find(x=>x.status!=="completed");
 if(!item){host.append(element("p","No unfinished production job in this calendar. Check Today for customer and other business work.","muted"));return;}
 const planned=item.platforms.map(x=>x.label+" "+dayText(x.local_date)+" "+x.local_time).join(" · ");
 host.append(element("strong",dayText(item.day)+" — "+(item.kind==="video"?"Video":"Social post")),
  element("p",item.title+" · "+item.audience,"muted"),
  element("p",item.platforms.length+" manual platform bookings: "+planned,"muted"),
  element("p",item.day>today?"This is an upcoming production job. You can preview the Work brief; scheduling confirmations open when the job is due.":"Copy the Work prompt, create the asset, schedule it yourself, tick the platforms and Complete.","notice"),
  anchor("Open posting job","/crm/social-job/?id="+encodeURIComponent(item.id),"btn primary"));
}
function renderAll(manual){
 const host=$("content-plan-placements");host.replaceChildren();
 for(const job of manual.jobs){
  const row=element("article",undefined,"task");
  const checked=job.platforms.filter(x=>x.scheduled).length;
  row.append(element("strong",dayText(job.day)+" · "+(job.kind==="video"?"Video":"Social")+
   " · "+job.title),
   element("p",checked+"/"+job.platforms.length+" scheduled by you · "+(job.status==="completed"?"COMPLETE":"TO DO"),"muted"));
  const platforms=element("ul");
  for(const x of job.platforms){
   const li=element("li",x.label+": "+dayText(x.local_date)+" at "+x.local_time+
    " · "+(x.scheduled?"Scheduled (owner confirmed)":"Suggested, not booked"));
   platforms.append(li);
  }
  row.append(platforms,anchor(job.status==="completed"?"View completed job":"Open job",
   "/crm/social-job/?id="+encodeURIComponent(job.id)));
  host.append(row);
 }
}
async function load(){
 try{
  const calendar=await get("/api/crm/production-calendar");
  const manual=await get("/api/crm/manual-social-jobs?from="+encodeURIComponent(calendar.period.start)+
   "&to="+encodeURIComponent(calendar.period.end));
  renderSummary(calendar,manual);renderNext(manual);renderAll(manual);
  status("Your manual production calendar is ready. No social platform was contacted or changed.");
 }catch(e){status("Could not read the live content calendar: "+(e.message||"unknown error")+
  ". Existing provider schedules remain unchanged.");}
}
void load();
