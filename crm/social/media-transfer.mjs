import {transferWithRetry} from "./transfer-request.mjs";
// Simplified verified-media transfer. A file is hosted but NEVER approved,
// drafted, scheduled or posted by this control. Source matching is server-side.
const root=document.getElementById("ewm-media-transfer");
if(root){
 const status=document.getElementById("ewm-media-transfer-status"),
  list=document.getElementById("ewm-media-transfer-list"),
  choose=document.getElementById("ewm-media-transfer-files"),
  button=document.getElementById("ewm-media-transfer-submit"),
  setup=document.getElementById("ewm-media-transfer-setup"),
  info=document.getElementById("ewm-media-transfer-info");
 let records=[],connected=false,busy=false;
 // A downloaded file can have any local name. Only its exact SHA-256
 // fingerprint identifies the approved source-catalogue entry.
 async function fingerprint(file){
  if(!globalThis.crypto?.subtle?.digest)
   throw Error("This browser cannot safely verify video files. Use an updated browser.");
  const bytes=await file.arrayBuffer();
  const hash=new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes));
  return [...hash].map(v=>v.toString(16).padStart(2,"0")).join("");
 }
 const make=(name,text,klass)=>{
  const el=document.createElement(name);
  if(text!==undefined)el.textContent=text;
  if(klass)el.className=klass;
  return el;
 };
 async function fetchJson(url,options={}){
  const r=await transferWithRetry(url,{credentials:"same-origin",cache:"no-store",
   headers:{accept:"application/json",...(options.headers||{})},...options});
  if(r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
   throw Error("The business system needs a fresh owner sign-in.");
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(data.error||"The media connection could not be checked.");
  return data;
 }
 async function refresh(){
  status.textContent="Checking your finished video files…";list.replaceChildren();
  button.disabled=true;
  try{
   const result=await fetchJson("/api/crm/media-staging");
   connected=result.configured===true;
   records=Array.isArray(result.items)?result.items:[];
   setup.hidden=connected;
   info.hidden=!connected;
   if(!connected){
    status.textContent="Media storage needs a one-time connection. Your videos remain safely saved in the Studio Library.";
   }else{
    const hosted=records.filter(x=>x.hosted).length;
    status.textContent=hosted+" of "+records.length+
     " catalogued video files hosted. Hosting is not approval or publication.";
   }
   for(const rec of records){
    const item=make("article",undefined,"ewm-media-transfer-item");
    const title=make("strong",rec.title||"Video");
    const note=make("p",rec.visual_hold?
      "Needs a corrected final screen before Facebook approval. Your video-production agent is responsible; no action is needed from you.":
      rec.hosted?"Video verified and privately hosted — publication still needs separate approval.":
      "Finished video saved in Library; exact file not yet hosted.");
    item.append(title,note);
    if(rec.hosted&&rec.url){
     const link=make("a","Preview the video");link.href=rec.url;link.target="_blank";link.rel="noopener noreferrer";
     item.append(link);
    }
    list.append(item);
   }
   button.disabled=!connected||!choose.files?.length;
  }catch(err){
   status.textContent=err instanceof Error?err.message:"Cannot verify your video records.";
   connected=false;button.disabled=true;
  }
 }
 choose.addEventListener("change",()=>{
  button.disabled=!connected||busy||!choose.files?.length;
  if(connected&&choose.files?.length){
   status.textContent="Ready to check "+choose.files.length+" video file"+(choose.files.length===1?"":"s")+
    ". Original filenames are not required; the system checks each file's exact contents.";
  }
 });
 button.addEventListener("click",async()=>{
  if(busy||!connected||!choose.files?.length)return;
  const files=[...choose.files];
  if(files.length>10){status.textContent="Choose up to ten video files at once.";return;}
  busy=true;button.disabled=true;choose.disabled=true;
  let success=0,skipped=0;const failures=[];
  try{
   for(const file of files){
    if(file.size<=0||file.size>12*1024*1024){
     failures.push(file.name+": file is empty or exceeds 12 MB.");continue;
    }
    status.textContent="Verifying the exact contents of "+file.name+"…";
    try{
     const digest=await fingerprint(file);
     const match=records.find(x=>x.sha256===digest);
     if(!match){
      failures.push(file.name+": the contents do not match a saved, verified Studio video. No upload was made.");
      continue;
     }
     if(match.visual_hold){failures.push(file.name+": this older version needs a corrected final screen. No upload was made.");continue;}
     if(match.hosted){skipped++;continue;}
     status.textContent="Verified original. Securely transferring "+file.name+"…";
     const r=await fetchJson("/api/crm/media-staging",{
      method:"POST",headers:{"content-type":"video/mp4","x-ewm-source-id":match.source_id},
      body:file
     });
     if(r.ok===true&&r.owner_approval===false&&r.post_scheduled===false){success++;}
     else failures.push(file.name+": no confirmed saved file.");
    }catch(error){failures.push(file.name+": "+(error instanceof Error?error.message:"transfer failed"));}
   }
   choose.value="";
   await refresh();
   status.textContent=success+" verified video"+(success===1?"":"s")+" stored. "+
    skipped+" already hosted; "+failures.length+" could not be transferred. "+
    (failures.length?failures.slice(0,3).join(" "):"All posts remain on hold; nothing was published.");
   document.dispatchEvent(new Event("ewm-social-updated"));
  }finally{busy=false;choose.disabled=false;button.disabled=!connected||!choose.files?.length;}
 });
 void refresh();
}
