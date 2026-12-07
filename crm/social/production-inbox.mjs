// Read-only media inbox and owner-confirmed HELD source metadata import.
// It never transfers MP4/PNG bytes, approves content, schedules or publishes anything.
import {parseStudioManifest} from "../library/library-manifest.mjs";
const el=id=>document.getElementById(id);
const MAX_BYTES=1048576;
const j=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);return n;};
const status=el("studio-inbox-status"),btn=el("studio-import-held"),manifest=el("studio-inbox-manifest");
let inventory=[],saved=[],recent=[],pending=[],running=false,inventoryDate="",recentDate="";
async function getInbox(){
 const r=await fetch("/api/crm/studio-library",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(r.redirected||!String(r.headers.get("content-type")).includes("application/json"))throw Error("Please sign in to the owner workspace.");
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(data.error||"Could not read the Social Media Library.");
 return data;
}
function report(message){if(status)status.textContent=message;}
function render(){
 el("studio-inbox-inventory").textContent=String(inventory.length);
 el("studio-inbox-imported").textContent=String(saved.length);
 el("studio-inbox-date").textContent=inventoryDate||"Not checked";
 btn.disabled=running||!inventory.length;
 const fresh=recent.filter(v=>!v.registered&&v.eligible_for_owner_intake===true),freshButton=el("studio-import-recent");
 if(freshButton){freshButton.disabled=running||!fresh.length;
 freshButton.textContent=fresh.length?"Register "+fresh.length+" new media references for review":"All recent media source records already registered";}
 const recentSummary=el("studio-inbox-latest-count");
 if(recentSummary)recentSummary.textContent=recent.length+
  " actual Library source records checked "+(recentDate||"date unknown")+
  "; "+fresh.length+" current versions not registered yet; "+
  recent.filter(v=>v.review_registration_state==="superseded_source_candidate").length+
  " superseded versions preserved as history. Source references are not verified final assets.";
 const latest=el("studio-inbox-latest");
 if(latest){
  latest.replaceChildren();
  const current=recent.filter(v=>v.eligible_for_owner_intake===true)
   .sort((a,b)=>Number(a.registered)-Number(b.registered));
  const history=recent.filter(v=>v.eligible_for_owner_intake!==true);
  const itemCard=(item)=>{
   const card=j("article");card.className="studio-plan-item";
   const state=item.review_registration_state==="superseded_source_candidate"?
    "Older version replaced by "+item.superseded_by:
    item.review_registration_state==="version_conflict"?"Conflicting source — held":
    item.registered?"Already registered for review":"Current version — ready to register for review";
   card.append(j("h3",item.title),j("p",(item.kind==="video"?"Video":"Artwork")+
    " · "+state+" · "+item.source_id));
   return card;
  };
  for(const item of current.slice(0,24))latest.append(itemCard(item));
  if(current.length>24){
   const more=j("details"),title=j("summary","Show "+(current.length-24)+" more current source references");
   const holder=j("div");holder.className="studio-plan-grid";
   for(const item of current.slice(24))holder.append(itemCard(item));
   more.append(title,holder);latest.append(more);
  }
  if(history.length){
   const older=j("details"),heading=j("summary","Older or disputed versions ("+history.length+") — kept for history");
   const holder=j("div");holder.className="studio-plan-grid";
   for(const item of history)holder.append(itemCard(item));
   older.append(heading,holder);latest.append(older);
  }
  if(!recent.length)latest.append(j("p","No new media sources in the latest catalog. The production automations continue independently."));
 }
 const list=el("studio-inbox-recent");list.replaceChildren();
 const entries=saved.slice(0,6);
 for(const rec of entries){
  const c=j("article");c.className="studio-plan-item";
  const h=j("h3",rec.title||"Held source");c.append(h,j("p","Recorded as "+(rec.status||"held")+" — not approved or published"));
  const review=j("button","Copy review instructions");review.type="button";
  review.addEventListener("click",async()=>{
   const brief=[
    "ENERGY WITH MARK — HELD CREATIVE REVIEW INSTRUCTIONS",
    "This is a source-only record, not a verified finished video or public post.",
    "Candidate: "+String(rec.title||""),
    "Source records: "+(Array.isArray(rec.caveats)?rec.caveats.join(" | "):"Check original Social Media Studio Library manifest."),
    "Please retrieve the genuine original media from my existing Social Media Studio Library before reviewing it.",
    "Check file availability, original SHA-256 where present, visual legibility, accurate sources and claims, appropriate rights, Australian context, and latest owner-approved brand assets.",
    "Suggest varied audience-specific Facebook, Instagram, TikTok or Shorts captions in Australian Years 5–7 English and prepare honest infographics/ideograms/charts only where useful.",
    "Do NOT invent customers, savings, data, testimonials, rebates or installations.",
    "Do NOT reuse past approvals for revised artwork. Keep all outputs HELD for review.",
    "No scheduling or publishing. Return final candidates and evidence to this same CRM for exact owner approval."
   ].join("\n");
   try{
    await navigator.clipboard.writeText(brief);
    report("Review instructions copied for "+rec.title+". Paste into your existing Social Media Studio conversation. Nothing was uploaded or published.");
   }catch{
    const fallback=el("studio-inbox-copy-fallback");fallback.hidden=false;fallback.value=brief;fallback.focus();fallback.select();
    report("Clipboard unavailable. Copy the review instructions from the box below. Nothing was sent.");
   }
  });
  const advanced=j("details");const summary=j("summary","Advanced: copy source handoff instructions");
  advanced.append(summary,review);c.append(advanced);list.append(c);
 }
 if(!entries.length)list.append(j("p","No Library source references have been registered in the CRM yet."));
}
async function refresh(){
 try{
  const data=await getInbox();
  inventory=Array.isArray(data.source_inventory)?data.source_inventory:[];
  recent=Array.isArray(data.recent_source_candidates)?data.recent_source_candidates:[];
  recentDate=String(data.recent_source_observed_at||"");
  saved=Array.isArray(data.crm_imports)?data.crm_imports:[];
  inventoryDate=String(data.source_inventory_observed_at||"");
  render();
  report("Library checked. "+recent.filter(v=>!v.registered&&v.eligible_for_owner_intake===true).length+
  " current source records ready to register as HELD; "+saved.length+
  " already recorded in CRM. This source register does not show file transfers. See Finished videos above for verified hosted media. No posts have been approved or published by source registration.");
 }catch(e){
  btn.disabled=true;
  const recentButton=el("studio-import-recent");if(recentButton)recentButton.disabled=true;
  report((e instanceof Error?e.message:"Library unavailable.")+" No content was changed or registered.");
 }
}
async function importHeld(rows){
 const batches=[];
 for(let i=0;i<rows.length;i+=25)batches.push(rows.slice(i,i+25));
 let imported=0,duplicates=0;
 for(let i=0;i<batches.length;i++){
  const r=await fetch("/api/crm/studio-library",{
   method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
   body:JSON.stringify({action:"intake_library_candidates",items:batches[i]})
  });
  if(r.redirected||!String(r.headers.get("content-type")).includes("application/json"))throw Error("Owner sign-in expired; stop this import.");
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(data.error||"A group could not be registered.");
  imported+=Number(data.imported||0);duplicates+=Number(data.duplicates||0);
  report("Safely registered "+imported+" held sources; "+duplicates+" already known. No media uploaded or published.");
 }
 return {imported,duplicates};
}
async function doImport(rows,kind){
 if(running||!rows.length)return;
 if(!window.confirm("Register "+rows.length+" "+kind+" as HELD references in the existing CRM? This does not upload finished media or approve, schedule or publish any posts."))return;
 running=true;btn.disabled=true;el("studio-inbox-manifest-import").disabled=true;
 const recentButton=el("studio-import-recent");if(recentButton)recentButton.disabled=true;
 try{
  const done=await importHeld(rows);
  pending=[];el("studio-inbox-preview").textContent="";
  report("Saved "+done.imported+" new HELD source references and skipped "+done.duplicates+" duplicates. Nothing published. Final assets still need a checked URL and approval.");
  await refresh();
  document.dispatchEvent(new Event("ewm-social-updated"));
 }catch(e){report((e instanceof Error?e.message:"Source intake failed.")+" Retry is safe; existing sources will not be duplicated.");}
 finally{running=false;el("studio-inbox-manifest-import").disabled=!pending.length;
 btn.disabled=!inventory.length;
 const recentButton=el("studio-import-recent");if(recentButton)recentButton.disabled=!recent.some(v=>!v.registered&&v.eligible_for_owner_intake===true);}
}
el("studio-import-recent")?.addEventListener("click",()=>void doImport(
  recent.filter(v=>!v.registered&&v.eligible_for_owner_intake===true).map(({kind,source_id,title,library_path,asset_member,source_sha256})=>
   ({kind,source_id,title,library_path,asset_member,source_sha256})),
  "genuine recent Library media sources"));
btn?.addEventListener("click",()=>void doImport(inventory.map(({kind,source_id,title,library_path,asset_member,source_sha256})=>({kind,source_id,title,library_path,asset_member,source_sha256})),"existing source records"));
manifest?.addEventListener("change",()=>{
 pending=[];el("studio-inbox-manifest-import").disabled=true;el("studio-inbox-preview").textContent="";
});
el("studio-inbox-parse")?.addEventListener("click",async()=>{
 const file=manifest?.files?.[0];pending=[];el("studio-inbox-manifest-import").disabled=true;
 try{
  if(!file||file.size>MAX_BYTES)throw Error("Choose one Studio intake JSON or CSV under 1 MB.");
  const rows=parseStudioManifest(await file.text(),file.name);
  if(!rows.length||rows.length>200)throw Error("Choose an original Studio manifest containing 1–200 source entries.");
  pending=rows;
  el("studio-inbox-preview").textContent=rows.length+" new production references ready to register as HELD only. Titles: "+
   rows.slice(0,5).map(x=>x.title).join("; ")+(rows.length>5?"…":"");
  el("studio-inbox-manifest-import").disabled=false;
  report("Source manifest checked. Review the titles and register only if it is the original task output.");
 }catch(e){report(e instanceof Error?e.message:"Manifest could not be checked.");}
});
el("studio-inbox-manifest-import")?.addEventListener("click",()=>void doImport(pending,"new Studio manifest entries"));
el("studio-inbox-refresh")?.addEventListener("click",()=>void refresh());
// Owner explicitly approved routine intake automation. Only the genuine,
 // already validated source-catalog entries are auto-registered as HELD.
 // This runs after an authenticated page visit, not as a background daemon.
 async function refreshAndRegisterTrustedSources(){
  await refresh();
  const trusted=recent.filter(v=>!v.registered&&v.eligible_for_owner_intake===true)
   .map(({kind,source_id,title,library_path,asset_member,source_sha256})=>
    ({kind,source_id,title,library_path,asset_member,source_sha256}));
  if(!trusted.length||running)return;
  running=true;btn.disabled=true;
  report("Recording "+trusted.length+" genuine source references as held research. No media is uploaded or approved.");
  try{
   const done=await importHeld(trusted);
   await refresh();
   report("Automatically registered "+done.imported+" new source reference"+(done.imported===1?"":"s")+
     " as HELD, skipping "+done.duplicates+" existing records. No owner action, upload or publication occurred.");
   document.dispatchEvent(new Event("ewm-social-updated"));
  }catch(e){report("Automatic source registration could not be completed: "+
    (e instanceof Error?e.message:"unknown error")+". The original files and records are unchanged.");}
  finally{running=false;btn.disabled=!inventory.length;}
 }
 void refreshAndRegisterTrustedSources();
