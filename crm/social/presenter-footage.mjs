// Owner-only direct presenter video intake, intentionally independent of publishing controls.
const root=document.getElementById("ewm-presenter-direct");
if(root){
 const input=root.querySelector("#ewm-presenter-files"),kind=root.querySelector("#ewm-presenter-kind");
 const upload=root.querySelector("#ewm-presenter-upload"),status=root.querySelector("#ewm-presenter-upload-status");
 const saved=root.querySelector("#ewm-presenter-saved"),url="/api/crm/presenter-footage",CHUNK=4*1024*1024;
 let connected=false,busy=false;
 const message=text=>{status.textContent=text;};
 const el=(tag,value)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=String(value);return node;};
 const setButton=()=>{const files=[...input.files],total=files.reduce((s,f)=>s+f.size,0);
  upload.disabled=busy||!connected||!files.length||files.length>5||total>350*1048576||
   files.some(f=>f.size>160*1048576||f.size<16||!/\.(mp4|mov|webm)$/i.test(f.name));};
 async function refresh(){
  const response=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  const body=await response.json();
  if(!response.ok)throw Error(body.error||"Could not check private video storage.");
  connected=Boolean(body.configured);saved.replaceChildren();
  if(!connected){message("Private storage is not connected. No files have been uploaded.");setButton();return;}
  const items=Array.isArray(body.items)?body.items:[];
  if(!items.length)saved.append(el("p","No recordings uploaded yet."));
  for(const item of items){
   const box=el("article");box.className="studio-plan-item";
   box.append(el("strong",item.name));
   box.append(el("p",item.kind==="raw"?"Raw footage received privately — editing has not started.":
    "Finished video received privately — quality review is still needed."));
   box.append(el("p",(item.bytes/1048576).toFixed(1)+" MB · "+new Date(item.received_at).toLocaleDateString("en-AU",{timeZone:"Australia/Melbourne"})));
   const button=el("button","Download private copy");button.type="button";
   button.addEventListener("click",()=>void download(item,button));box.append(button);
   saved.append(box);
  }
  message("Private video storage connected. Uploading does not edit, approve or publish a video.");setButton();
 }
 async function download(item,button){
  button.disabled=true;message("Retrieving the private video…");
  try{const blobs=[];
   for(let i=0;i<item.parts;i++){
    const response=await fetch(url+"?id="+encodeURIComponent(item.id)+"&part="+i,{credentials:"same-origin",cache:"no-store"});
    if(!response.ok)throw Error("A video part could not be retrieved.");
    blobs.push(await response.blob());
   }
   const blob=new Blob(blobs,{type:item.format==="webm"?"video/webm":"video/mp4"});
   if(blob.size!==item.bytes)throw Error("The downloaded size did not match.");
   const u=URL.createObjectURL(blob),a=el("a");a.href=u;a.download=item.name;
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
   message("Private copy downloaded. No approval or publication occurred.");
  }catch(error){message(error.message||"Unable to retrieve the video.");}finally{button.disabled=false;}
 }
 async function send(file,number,count){
  const id=crypto.randomUUID(),parts=Math.ceil(file.size/CHUNK);
  const common={"x-ewm-footage-id":id,"x-ewm-footage-name":file.name,
   "x-ewm-footage-kind":kind.value,"x-ewm-footage-bytes":String(file.size),
   "x-ewm-footage-parts":String(parts)};
  for(let i=0;i<parts;i++){
   const data=await file.slice(i*CHUNK,Math.min((i+1)*CHUNK,file.size)).arrayBuffer();
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
   message("Uploading "+number+" of "+count+": "+file.name+" — "+Math.round(i/parts*100)+"%");
   const response=await fetch(url,{method:"POST",credentials:"same-origin",body:data,
    headers:{...common,"content-type":"application/octet-stream","x-ewm-footage-stage":"part",
     "x-ewm-footage-index":String(i),"x-ewm-chunk-sha256":digest}});
   const result=await response.json();
   if(!response.ok||!result.ok)throw Error(result.error||"Could not upload this video.");
  }
  const r=await fetch(url,{method:"POST",credentials:"same-origin",
   headers:{...common,"x-ewm-footage-stage":"finish"}});
  const completed=await r.json();if(!r.ok||!completed.ok)throw Error(completed.error||"Video upload was not verified.");
 }
 input.addEventListener("change",()=>{setButton();const files=[...input.files];
  if(!files.length)return message("Choose your raw or finished video files.");
  message(upload.disabled?"Choose up to five MP4, MOV or WebM clips, 350 MB combined, with each under 160 MB.":
   files.length+" file(s) selected. Select Upload to store them privately.");
 });
 upload.addEventListener("click",async()=>{
  if(busy||!connected)return;setButton();if(upload.disabled)return;
  const files=[...input.files];busy=true;setButton();input.disabled=true;kind.disabled=true;
  try{for(let i=0;i<files.length;i++)await send(files[i],i+1,files.length);
   input.value="";await refresh();
   message(files.length+" video file(s) privately received. Editing and quality checks are separate; nothing published.");
  }catch(error){message(error.message||"Upload failed. Nothing was approved or published.");}
  finally{busy=false;input.disabled=false;kind.disabled=false;setButton();}
 });
 refresh().catch(error=>{connected=false;setButton();message(error.message||"Video storage unavailable.");});
}