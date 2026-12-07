// Owner-only copy handoff to connected ChatGPT Metricool tools.
import {approvedMetricoolHandoff,APPROVED_SOCIAL_BATCH_STATES} from "./approved-scheduling-policy.mjs";
// No scheduling API call, no CRM mutation, no inferred provider receipt.
const select=document.getElementById("studio-approved-batch");
const button=document.getElementById("studio-copy-approved");
const allButton=document.getElementById("studio-copy-all-approved");
let approvedIds=[];
const status=document.getElementById("studio-schedule-status");
const fallback=document.getElementById("studio-approved-transfer");
const allowed=APPROVED_SOCIAL_BATCH_STATES;
async function ownerGet(query=""){
 const r=await fetch("/api/crm/social-workspace"+query,{
  credentials:"same-origin",cache:"no-store",headers:{"accept":"application/json"}
 });
 const ct=r.headers.get("content-type")||"";
 if(r.redirected||!ct.includes("application/json"))throw Error("Owner sign-in required to access the social workspace.");
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(data.error||"Could not check the approved work order.");
 return data;
}

async function refresh(){
 try{
  const before=select.value;
  const data=await ownerGet();
  const batches=(data.batches||[]).filter(b=>allowed.has(b.status));
  approvedIds=batches.map(b=>b.id).filter(Boolean).slice(0,8); 
  if(allButton){allButton.disabled=!approvedIds.length;allButton.textContent=approvedIds.length?("Copy "+(batches.length>approvedIds.length?approvedIds.length+" of "+batches.length:"all "+approvedIds.length)+" approved batch"+(approvedIds.length===1?"":"es")+" for scheduling"):"No approved batches to hand off";}
  select.replaceChildren();
  const empty=document.createElement("option");empty.value="";empty.textContent=batches.length?"Choose an approved batch…":"No approved batches yet";select.append(empty);
  for(const b of batches){
   const option=document.createElement("option");option.value=b.id;
   option.textContent="Approved batch "+b.id+" ("+(b.item_count||0)+" posts)";
   select.append(option);
  }
  if(batches.some(b=>b.id===before))select.value=before;
  button.disabled=!select.value;
  if(!batches.length)status.textContent="No approved posts yet. Review and approve finished posts first; nothing is scheduled.";
 }catch(e){button.disabled=true;if(allButton)allButton.disabled=true;status.textContent=(e instanceof Error?e.message:"Could not read the approved batches.")+" No scheduling action was taken.";}
}
select?.addEventListener("change",()=>{button.disabled=!select.value;fallback.hidden=true;fallback.value="";});
button?.addEventListener("click",async()=>{
 if(!select.value)return;
 const chosen=select.value;button.disabled=true;status.textContent="Rechecking the exact approved batch, source dates and media…";
 try{
  const order=await ownerGet("?work_order="+encodeURIComponent(chosen));
  const text=approvedMetricoolHandoff(order);
  try{
   await navigator.clipboard.writeText(text);
   status.textContent="Approved work order copied. Open ChatGPT, paste it, and ask for Metricool scheduling. Nothing has been scheduled yet.";
  }catch{
   fallback.value=text;fallback.hidden=false;fallback.focus();fallback.select();
   status.textContent="Clipboard unavailable. Select and copy the text below into ChatGPT. Nothing has been scheduled yet.";
  }
 }catch(e){status.textContent=(e instanceof Error?e.message:"This batch is not ready.")+" Nothing has been scheduled.";}
 finally{button.disabled=!select.value;}
});
allButton?.addEventListener("click",async()=>{
 if(!approvedIds.length)return;
 const selected=[...approvedIds];
 allButton.disabled=true;
 status.textContent="Rechecking all approved original files, captions and future publishing times…";
 const ready=[],held=[];
 for(const id of selected){
  try{
   const order=await ownerGet("?work_order="+encodeURIComponent(id));
   ready.push(approvedMetricoolHandoff(order));
  }catch{held.push(id);}
 }
 if(!ready.length){
  status.textContent="No approved work order is currently ready for scheduling. The original posts are unchanged.";
  allButton.disabled=false;return;
 }
 const packageText="ENERGY WITH MARK — BATCH SCHEDULING REQUEST\n"+
  "Use the connected Metricool app to check all live accounts, avoid duplicate action keys, "+
  "schedule only valid owner-approved items and return exact provider post IDs and states. "+
  "Do not count accepted or scheduled as published. Do not substitute or invent artwork.\n\n"+
  ready.join("\n\n--- NEXT APPROVED BATCH ---\n\n");
 try{
  await navigator.clipboard.writeText(packageText);
  status.textContent=ready.length+" verified approved batch"+(ready.length===1?"":"es")+
   " copied together. Paste once into ChatGPT to schedule through the connected Metricool app. "+
   (held.length?held.length+" older or incomplete batches were safely held. ":"")+
   "No scheduling or publishing has been claimed.";
 }catch{
  fallback.value=packageText;fallback.hidden=false;fallback.focus();fallback.select();
  status.textContent="Copy all the approved batch details below into ChatGPT. "+
   (held.length?held.length+" batches held for recheck. ":"")+"Nothing has been scheduled yet.";
 }
 allButton.disabled=false;
});
document.addEventListener("ewm-social-updated",refresh);
refresh();
