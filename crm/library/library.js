import {parseStudioManifest} from "./library-manifest.mjs";
const $=s=>document.querySelector(s);
const status=$("#library-status"),packs=$("#library-packs"),imports=$("#library-imports"),knowledge=$("#library-knowledge");
const file=$("#library-file"),review=$("#library-review"),submit=$("#library-import"),preview=$("#library-preview"),msg=$("#library-import-status");
let pending=null,sourceInventory=[];
const node=(tag,content,klass)=>{const el=document.createElement(tag);if(content!==undefined)el.textContent=String(content);if(klass)el.className=klass;return el;};
function card(title,description,details){
 const el=node("article",undefined,"library-entry");el.append(node("h3",title),node("p",description));
 if(details){const d=node("p",details,"library-note");el.append(d);}
 return el;
}
function setPending(value){
 pending=value;submit.disabled=!value?.length;preview.replaceChildren();
 if(!value?.length)return;
 const p=node("p",value.length+" source candidate(s) parsed; all will enter CRM as HELD, not approved.");
 preview.append(p);
 const ol=node("ol");
 for(const v of value.slice(0,30))ol.append(node("li",v.source_id+" — "+v.title+" ["+v.kind+"]"));
 if(value.length>30)ol.append(node("li","+"+(value.length-30)+" further source references."));
 preview.append(ol);
}
file?.addEventListener("change",()=>{setPending(null);msg.textContent="Source file changed. Review it before importing.";});
async function load(){
 try{
  const res=await fetch("/api/crm/studio-library",{headers:{accept:"application/json"},credentials:"same-origin",cache:"no-store"});
  const data=await res.json();if(!res.ok)throw Error(data.error||"Owner source register could not be read.");
  status.textContent="Source register available. "+(data.crm_imports||[]).length+" unique imported production-source records in the CRM. Imports and source references never authorize publishing.";
  sourceInventory=Array.isArray(data.source_inventory)?data.source_inventory:[];
  $("#existing-inventory-status").textContent=sourceInventory.length+" owner-only source references available; grouped imports register metadata as HELD only.";
  packs.replaceChildren();
  for(const p of data.reference_packs||[]){
   const record=card(p.title,p.id+" · Historical source reference only — not ready for one-click approval.");
   const extra=node("details");extra.append(node("summary","Source filenames (optional)"),
    node("p","Original Library file: "+p.source_path+"; manifest: "+p.manifest+"; historical status: "+p.status,"library-note"));
   record.append(extra);packs.append(record);
  }
  imports.replaceChildren();
  if(!data.crm_imports?.length)imports.append(node("p","No ChatGPT production references have been registered into CRM yet."));
  for(const x of data.crm_imports||[]){
   const c=card(x.title,x.status+" · revision "+x.revision,"Recorded "+x.created_at);
   const link=node("a","Open / revise this held brief in Social");
   link.href="/crm/social/";c.append(link);imports.append(c);
  }
  knowledge.replaceChildren();
  for(const k of data.knowledge_sources||[])knowledge.append(card(k.title,k.scope,"Review status: "+k.status+". Source: "+k.source));
  for(const k of data.public_reference_topics||[]){
   const c=card(k.title,k.summary,"Verified official source review: "+k.checked_at);
   const link=node("a","Open published official source");link.href=k.url;link.target="_blank";link.rel="noopener noreferrer";c.append(link);
   knowledge.append(c);
  }
 }catch(err){
  status.textContent=err instanceof Error?err.message:"Could not load owner library source register.";
 }
}
review?.addEventListener("click",async()=>{
 review.disabled=true;setPending(null);
 try{
  const chosen=file.files?.[0];if(!chosen||chosen.size>1048576)throw Error("Choose an original JSON/CSV source manifest under 1 MB.");
  const found=parseStudioManifest(await chosen.text(),chosen.name);
  setPending(found);msg.textContent=found.length+" verified-format metadata entries prepared. These files remain in ChatGPT Library and all imported entries will be HELD.";
 }catch(err){msg.textContent=err instanceof Error?err.message:"Cannot read this source manifest.";}
 finally{review.disabled=false;}
});
submit?.addEventListener("click",async()=>{
 if(!pending?.length)return;
 if(!window.confirm("Register "+pending.length+" sources in the existing Social CRM as HELD drafts? This will NOT upload media or transfer prior approvals, and it will not schedule or publish posts."))return;
 const rows=pending;review.disabled=true;submit.disabled=true;
 let imported=0,duplicates=0,done=0;
 try{
  for(let offset=0;offset<rows.length;offset+=25){
   const res=await fetch("/api/crm/studio-library",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({action:"intake_library_candidates",items:rows.slice(offset,offset+25)})});
   const data=await res.json();if(!res.ok)throw Error(data.error||"This batch could not be saved.");
   imported+=Number(data.imported||0);duplicates+=Number(data.duplicates||0);done+=Number(data.received||0);
   msg.textContent="Checked "+done+" of "+rows.length+": "+imported+" held sources saved; "+duplicates+" already present; zero publishing actions.";
  }
  setPending(null);msg.textContent="Finished: "+imported+" held references recorded, "+duplicates+" duplicate references. Originals remain in Library; no upload or publication.";
  await load();
 }catch(err){
  msg.textContent="Stopped after "+done+" rows: "+(err instanceof Error?err.message:"Unknown error")+". Retrying safely deduplicates completed references.";
 }finally{review.disabled=false;submit.disabled=!pending?.length;}
});
void load();

const v5Category=$("#v5-category"),v5Query=$("#v5-query"),v5Status=$("#v5-status"),v5Results=$("#v5-results"),v5More=$("#v5-more");
let v5Offset=0,v5Count=0,v5Current="";
const linkedQuery=new URLSearchParams(location.search).get("q");
if(linkedQuery&&v5Query)v5Query.value=linkedQuery.trim().slice(0,110);
async function loadV5(more=false){
 const query=String(v5Query.value||"").trim().slice(0,110),category=String(v5Category.value||"");
 const key=category+"|"+query;
 if(!more||key!==v5Current){v5Offset=0;v5Current=key;v5Results.replaceChildren();}
 v5More.hidden=true;v5Status.textContent="Searching private V5 research…";
 try{
  const url="/api/crm/v5-knowledge?"+new URLSearchParams({q:query,category,offset:String(v5Offset)});
  const res=await fetch(url,{credentials:"same-origin",cache:"no-store"});
  const data=await res.json();if(!res.ok)throw Error(data.error||"Research could not be loaded.");
  if(!v5Category.dataset.initialized){
   const labels={customer_enquiries:"Customer enquiries",investment_objections:"Investment objections",real_world_use_cases:"Real-world use cases",equipment_safety_warranties:"Equipment, safety and warranties",decision_scenarios:"Decision scenarios",system_failures:"System failures",usage_profiles:"Usage/load profiles",tariff_vpp_network:"Tariff, network and VPP",buying_mistakes:"Buying mistakes"};
   for(const [id,count] of Object.entries(data.categories||{})){const o=node("option",(labels[id]||id)+" ("+count+")");o.value=id;v5Category.append(o);}
   v5Category.dataset.initialized="true";
  }
  v5Count=Number(data.total_matches||0);
  for(const entry of data.entries||[])v5Results.append(card(entry.question_or_situation,entry.research_note,entry.id+" · Historical reference — refresh sources before use"));
  v5Offset+=Number(data.entries?.length||0);
  v5More.hidden=v5Offset>=v5Count;
  v5Status.textContent=v5Count+" matches; "+v5Offset+" displayed. Total historical items: 900. No current facts or public approvals certified.";
 }catch(err){v5Status.textContent=err instanceof Error?err.message:"Research unavailable.";}
}
$("#v5-search")?.addEventListener("click",()=>void loadV5(false));
v5Category?.addEventListener("change",()=>void loadV5(false));
v5Query?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();void loadV5(false);}});
v5More?.addEventListener("click",()=>void loadV5(true));
void loadV5(false);

for(const [button,group] of [["#existing-videos","video"],["#existing-batch06","batch06"],["#existing-carousel","carousel"]]){
 $(button)?.addEventListener("click",()=>{
  const selected=sourceInventory.filter(x=>x.source_group===group).map(x=>({
   kind:x.kind,source_id:x.source_id,title:x.title,
   library_path:x.library_path,asset_member:x.asset_member,source_sha256:x.source_sha256
  }));
  setPending(selected);
  msg.textContent=selected.length+" verified-source metadata references ready for owner confirmation. All stay HELD; no media bytes are transferred or published.";
  if(selected.length)$("#library-import").scrollIntoView({block:"center"});
 });
}
