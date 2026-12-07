// Owner-only, read-only plan from exact approved CRM work orders.
// This screen never posts, changes original approved times, or bypasses platform consent.
import {approvedMetricoolHandoff,APPROVED_SOCIAL_BATCH_STATES} from "./approved-scheduling-policy.mjs";
const root=document.getElementById("ewm-publishing-calendar");
if(root){
 const list=document.getElementById("ewm-publishing-calendar-list"),
  status=document.getElementById("ewm-publishing-calendar-status"),
  button=document.getElementById("ewm-publishing-run"),
  output=document.getElementById("ewm-publishing-copy");
 const limit=20,reserve=18,maximum=8;
 let prepared=[];
 const safe=async url=>{
  const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(r.redirected||!r.ok||!(r.headers.get("content-type")||"").includes("application/json"))
   throw Error("Owner sign-in or verified work order unavailable");
  return r.json();
 };
 const el=(tag,txt)=>{const e=document.createElement(tag);e.textContent=String(txt);return e;};
 function propose(rows){
  const out=[],used=new Map(),identity=new Set(),daily=new Set();
  const sorted=[...rows].sort((a,b)=>String(a.item.publish_at).localeCompare(String(b.item.publish_at)));
  for(const row of sorted){
   const item=row.item,when=new Date(item.publish_at);
   const day=Number.isFinite(when.getTime())?
    new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).format(when):"";
   const month=day.slice(0,7);
   const duplicate=identity.has(item.action_key)||daily.has(day+"|"+item.platform);
   const invalid=duplicate||!day||when<=new Date(Date.now()+20*60000)||
    !/^[a-f0-9]{64}$/i.test(String(item.action_key||""))||
    !["facebook","instagram","tiktok","youtube"].includes(item.platform);
   let route="Held for check";
   if(!invalid){
    const count=used.get(month)||0;
    route=month==="2026-11"?"Chrome direct — November Metricool full":count<reserve?"Metricool — live quota check first":"Chrome direct — Work required";
    if(month!=="2026-11"&&count<reserve)used.set(month,count+1);
    identity.add(item.action_key);daily.add(day+"|"+item.platform);
   }
   out.push({...row,route,day});
  }
  return out;
 }
 async function load(){
  button.disabled=true;status.textContent="Checking approved posts and calendar…";
  try{
   const index=await safe("/api/crm/social-workspace");
   const batches=(index.batches||[]).filter(b=>APPROVED_SOCIAL_BATCH_STATES.has(b.status)).slice(0,maximum);
   const rows=[],held=[];
   for(const b of batches){
    try{
     const order=await safe("/api/crm/social-workspace?work_order="+encodeURIComponent(b.id));
     approvedMetricoolHandoff(order);
     for(const item of order.work_order.items)rows.push({item,
      batch_id:order.work_order.batch_id,manifest_sha256:order.manifest_sha256});
    }catch{held.push(b.id);}
   }
   prepared=propose(rows);
   list.replaceChildren();
   if(!prepared.length)list.append(el("p","No current, fully approved and rechecked posts to send."));
   const ul=document.createElement("ul");
   for(const x of prepared.slice(0,40)){
    const item=x.item;
    ul.append(el("li",String(item.platform)+" · "+new Date(item.publish_at).toLocaleString("en-AU",
      {timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"})+
      " · "+x.route+" · "+String(item.title||item.concept||"Saved post")));
   }
   if(prepared.length)list.append(ul);
   if(prepared.length>40)list.append(el("p",(prepared.length-40)+" further platform posts not shown."));
   const executable=prepared.filter(x=>x.route!=="Held for check");
   button.disabled=!executable.length;
   status.textContent=executable.length+" approved platform post"+(executable.length===1?"":"s")+
    " in this publishing run. November has 20 booked Metricool slots and is full for new allocations. Metricool Free allows "+limit+" published platform posts per month; "+
    reserve+" is a conservative planning allocation, not a verified remaining quota."+
    (held.length?" "+held.length+" stale or uncertain batches held.":"")+
    " Nothing here is scheduled yet.";
  }catch(e){prepared=[];list.replaceChildren();
   status.textContent="Cannot verify approved posting calendar. No posts changed.";}
 }
 button.addEventListener("click",async()=>{
  const chosen=prepared.filter(x=>x.route!=="Held for check");
  if(!chosen.length)return;
  button.disabled=true;status.textContent="Rechecking exact approval before preparing the publishing run…";
  const verified=new Map(),held=[];
  for(const entry of chosen){
   if(verified.has(entry.batch_id))continue;
   try{
    const order=await safe("/api/crm/social-workspace?work_order="+encodeURIComponent(entry.batch_id));
    approvedMetricoolHandoff(order);
    if(order.manifest_sha256!==entry.manifest_sha256)throw Error("Approval changed");
    verified.set(entry.batch_id,order);
   }catch{held.push(entry.batch_id);}
  }
  if(!verified.size){status.textContent="No current approved posts remain. Nothing sent.";await load();return;}
  const jobs=chosen.filter(x=>verified.has(x.batch_id)).map(x=>({
   batch_id:x.batch_id,manifest_sha256:x.manifest_sha256,
   route_candidate:x.route,item:x.item
  }));
  const prompt=[
   "ENERGY WITH MARK — OWNER APPROVED SINGLE PUBLISHING RUN",
   "The owner approved these exact contents and publishing dates in the CRM. This message is a delegated execution request, not proof of publication.",
   "For November 2026, Metricool has 20 confirmed scheduled placements and the owner reports the month full; use direct Chrome platform scheduling for any additional November posts. For other months check the live Metricool allowance first and hold uncertain posts.",
   "For items that cannot be published by Metricool due to its real quota, unavailable destination or provider error, use ChatGPT Work browser with the owner's authorised, already signed-in Chrome tabs ONLY if browser access is available and expressly permitted. Do not bypass platform security or login checks.",
   "Verify the real platform account, exact original SHA, media availability, format, unchanged caption, video audio, brand and rights evidence, and the owner's date and time in Australia/Melbourne. Never invent a media URL or substitute content.",
   "Before every action search the provider planner and destination account for the same exact action_key/media/date. Hold any item that is already posted, uncertain, expired or changed. Do not schedule the same platform twice.",
   "Use a single proposed schedule with distinct slots; never silently move a previously approved posting time. If a requested date is stale or conflicts, HOLD and ask for a refreshed CRM approval.",
   "Open the exact owner-only original preview inside authorised Chrome if necessary, download its genuine bytes, and upload within the platform website. If an original is inaccessible or private to another browser session, HOLD rather than pretend upload succeeded.",
   "Capture the actual provider post ID, scheduled status, scheduled local time and public URL when available. Scheduled is NOT published. At or after posting, perform a separate platform readback before marking the post published.",
   "Do not change or remove an already scheduled provider post without explicit owner authority. No unapproved platforms, claims, accounts, ads, emails or outreach.",
   "Metricool use and Chrome browser fallback depend on available connected tools and active user permissions. If Chrome Work is unavailable, prepare a short owner task with the ready original and exact platform URL; DO NOT claim it ran.",
   "When finished, provide a short platform-by-platform report: verified scheduled, verified published, held with reason, and remaining Metricool allowance (only if actually observed).",
   "",
   "Exact approved platform items (do not edit):",
   JSON.stringify({schema:"ewm-hybrid-publishing-run-v1",timezone:"Australia/Melbourne",
    metricool_limit:limit,conservative_reserve:reserve,actual_remaining_quota:"NOV_2026_FULL_OTHER_MONTHS_UNVERIFIED",
    generated_at:new Date().toISOString(),items:jobs},null,2)
  ].join("\n");
  try{
   await navigator.clipboard.writeText(prompt);
   output.hidden=true;
   status.textContent=jobs.length+" approved platform jobs copied for one ChatGPT publishing run. Open ChatGPT Work, paste once and allow Chrome-tab access when prompted. Nothing has been posted by this page."+
    (held.length?" "+held.length+" batches changed and were excluded.":"");
  }catch{
   output.hidden=false;output.value=prompt;output.focus();output.select();
   status.textContent="Clipboard blocked. Copy the publishing run below into ChatGPT Work. Nothing has been posted.";
  }
  button.disabled=false;
 });
 document.addEventListener("ewm-social-updated",()=>void load());
 void load();
}
