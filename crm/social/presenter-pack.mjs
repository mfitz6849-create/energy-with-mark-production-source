// Client-only, uncompressed ZIP. Uses browser File/Blob objects; no network, CRM, D1 or paid service.
const MAX_CLIPS=10, MAX_TOTAL_BYTES=350*1024*1024, MAX_ENTRY_BYTES=350*1024*1024;
const utf8=new TextEncoder();
const encoder=x=>utf8.encode(String(x));
const table=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0;}
const u16=(view,n,v)=>view.setUint16(n,v,true);
const u32=(view,n,v)=>view.setUint32(n,v>>>0,true);
function fixedName(value){
 let name=String(value||"").replaceAll("\\","/").split("/").pop()
  .normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g,"").replace(/[^\w.\- ()]/g,"_")
  .replace(/^\.+/,"").trim().slice(0,105);
 if(!name||name==="."||name==="..")name="raw-video";
 return name;
}
function serialFile(name,blob){return {name,blob,size:blob.size};}
function textFile(name,text){return serialFile(name,new Blob([String(text||"")],{type:"text/plain;charset=utf-8"}));}
function bytesInfo(len){return Number.isSafeInteger(len)&&len>=0&&len<=MAX_ENTRY_BYTES;}
function dateTime(date){
 const d=new Date(date);
 const year=Math.max(1980,Math.min(2107,d.getUTCFullYear()));
 const stamp=((year-1980)<<9)|((d.getUTCMonth()+1)<<5)|d.getUTCDate();
 const time=(d.getUTCHours()<<11)|(d.getUTCMinutes()<<5)|(Math.floor(d.getUTCSeconds()/2));
 return {time,stamp};
}
async function crcOf(blob,onChunk){
 let crc=0xffffffff;const reader=blob.stream().getReader();
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   for(let i=0;i<value.length;i++)crc=table[(crc^value[i])&255]^(crc>>>8);
   onChunk?.(value.length);
  }
 }finally{reader.releaseLock();}
 return (crc^0xffffffff)>>>0;
}
function localHeader(nameBytes,len,crc,t){
 const out=new Uint8Array(30+nameBytes.length),v=new DataView(out.buffer);
 u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x0800);u16(v,8,0);
 u16(v,10,t.time);u16(v,12,t.stamp);
 u32(v,14,crc);u32(v,18,len);u32(v,22,len);u16(v,26,nameBytes.length);u16(v,28,0);
 out.set(nameBytes,30);return out;
}
function centralHeader(nameBytes,len,crc,t,offset){
 const out=new Uint8Array(46+nameBytes.length),v=new DataView(out.buffer);
 u32(v,0,0x02014b50);u16(v,4,20);u16(v,6,20);u16(v,8,0x0800);u16(v,10,0);
 u16(v,12,t.time);u16(v,14,t.stamp);
 u32(v,16,crc);u32(v,20,len);u32(v,24,len);
 u16(v,28,nameBytes.length);u16(v,30,0);u16(v,32,0);u16(v,34,0);u16(v,36,0);
 u32(v,38,0);u32(v,42,offset);out.set(nameBytes,46);return out;
}
function endOfCentral(count,len,offset){
 const out=new Uint8Array(22),v=new DataView(out.buffer);
 u32(v,0,0x06054b50);u16(v,4,0);u16(v,6,0);
 u16(v,8,count);u16(v,10,count);u32(v,12,len);u32(v,16,offset);u16(v,20,0);
 return out;
}
export function validateVideoPack(files){
 if(!Array.isArray(files)||!files.length)return {ok:false,error:"Choose at least one raw video clip."};
 if(files.length>MAX_CLIPS)return {ok:false,error:"Use up to ten raw video clips per package."};
 let bytes=0;
 for(const file of files){
  if(!file||typeof file.name!=="string"||!file.name||typeof file.size!=="number"||
    !bytesInfo(file.size)||file.size===0||typeof file.stream!=="function"||
    !/\.(mp4|mov|webm)$/i.test(file.name))
   return {ok:false,error:"Choose non-empty MP4, MOV or WebM files. Other file types are held."};
  bytes+=file.size;
  if(bytes>MAX_TOTAL_BYTES)return {ok:false,error:"The raw clips exceed 350 MB in total. Make smaller groups of takes."};
 }
 return {ok:true,count:files.length,total_bytes:bytes};
}
export async function buildPresenterVideoPack({files,filmingBrief="",editingInstructions="",onProgress}={}){
 const check=validateVideoPack(files);
 if(!check.ok)throw Error(check.error);
 if(typeof editingInstructions!=="string"||!editingInstructions.includes("HELD FOR OWNER REVIEW"))
  throw Error("Create the editing instructions first. No package was made.");
 const originalNames=new Set();
 const clipNames=files.map(f=>{
  const initial=fixedName(f.name).replace(/\.(mp4|mov|webm)$/i,"");
  const extension=/\.([a-z0-9]+)$/i.exec(f.name)?.[1].toLowerCase()||"mp4";
  let name=initial+"."+extension;
  for(let i=2;originalNames.has(name.toLowerCase());i++)name=initial.slice(0,85)+"-take-"+i+"."+extension;
  originalNames.add(name.toLowerCase());
  return "raw/"+name;
 });
 const manifest={
  schema:"ewm-presenter-edit-pack-v1",
  production_status:"raw_source_only_not_uploaded_to_chatgpt_not_edited_not_approved_not_published",
  contains_raw_video:true,
  clip_count:check.count,
  total_raw_bytes:check.total_bytes,
  notes:"ZIP CRC32 verifies package integrity, not factual accuracy, owner rights or customer approval.",
  files:clipNames.map((path,i)=>({path,original_name:files[i].name,byte_size:files[i].size})),
  required_next_step:"Attach this ZIP to the existing ChatGPT Social Video Production conversation. Nothing has been transmitted by the CRM."
 };
 const entries=[
  textFile("README_NEXT_STEP.txt","ENERGY WITH MARK PRESENTER VIDEO — RAW FOOTAGE PACKAGE\n"+
   "This ZIP was assembled on your own computer, without uploading the video to the CRM.\n"+
   "Next: attach this whole ZIP to your existing ChatGPT Social Video Production conversation.\n"+
   "Ask ChatGPT to use EDIT_INSTRUCTIONS.txt and FILMING_BRIEF.txt, then create the finished video.\n"+
   "Keep every output HELD for your review. A ZIP is not proof of completed editing, scheduling or publishing.\n"),
  textFile("EDIT_INSTRUCTIONS.txt",editingInstructions),
  textFile("FILMING_BRIEF.txt",filmingBrief||"No filming brief was selected. Preserve the exact spoken words and request fact review."),
  textFile("MANIFEST.json",JSON.stringify(manifest,null,2)+"\n"),
  ...files.map((f,i)=>serialFile(clipNames[i],f))
 ];
 let written=0,centralBytes=0,progress=0;
 const parts=[],central=[],stamp=dateTime(new Date());
 for(let i=0;i<entries.length;i++){
  const entry=entries[i],nb=encoder(entry.name);
  if(nb.length>65535||!bytesInfo(entry.size))throw Error("The selected file is too large for this package.");
  const crc=await crcOf(entry.blob,n=>{progress+=n;onProgress?.({file:entry.name,read_bytes:progress,total_bytes:check.total_bytes});});
  const lh=localHeader(nb,entry.size,crc,stamp),ch=centralHeader(nb,entry.size,crc,stamp,written);
  written+=lh.length+entry.size;centralBytes+=ch.length;
  if(written+centralBytes>0xffffffff)throw Error("The ZIP would exceed its safe size limit.");
  parts.push(lh,entry.blob);central.push(ch);
 }
 const final=new Blob([...parts,...central,endOfCentral(entries.length,centralBytes,written)],{type:"application/zip"});
 onProgress?.({file:"complete",read_bytes:check.total_bytes,total_bytes:check.total_bytes});
 return {blob:final,manifest,filename:"EWM_Presenter_Raw_Footage_Edit_Pack.zip",
   status:"prepared_on_this_device_not_uploaded",clipCount:check.count};
}
