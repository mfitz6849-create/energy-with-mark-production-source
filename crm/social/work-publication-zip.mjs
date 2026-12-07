// Browser-only complete Work ZIP: original media verified against immutable
// owner-approved SHA-256 plus exact schedule and instructions. No network writes.
const encoder=new TextEncoder(),MAX=250*1024*1024;
const crcTable=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcTable[n]=c>>>0;}
const put16=(v,n,x)=>v.setUint16(n,x,true),put32=(v,n,x)=>v.setUint32(n,x>>>0,true);
const hex=array=>Array.from(new Uint8Array(array),x=>x.toString(16).padStart(2,"0")).join("");
async function crc(blob){let result=0xffffffff;const reader=blob.stream().getReader();
 try{while(true){const {done,value}=await reader.read();if(done)break;
  for(let i=0;i<value.length;i++)result=crcTable[(result^value[i])&255]^(result>>>8);
 }}finally{reader.releaseLock();}
 return(result^0xffffffff)>>>0;
}
function header(name,size,checksum,offset,central=false){
 const bytes=encoder.encode(name),out=new Uint8Array((central?46:30)+bytes.length),v=new DataView(out.buffer);
 if(central){
  put32(v,0,0x02014b50);put16(v,4,20);put16(v,6,20);put16(v,8,0x0800);
  put16(v,10,0);put16(v,12,0);put16(v,14,0);
  put32(v,16,checksum);put32(v,20,size);put32(v,24,size);
  put16(v,28,bytes.length);put16(v,30,0);put16(v,32,0);put16(v,34,0);put16(v,36,0);
  put32(v,38,0);put32(v,42,offset);out.set(bytes,46);
 }else{
  put32(v,0,0x04034b50);put16(v,4,20);put16(v,6,0x0800);put16(v,8,0);
  put16(v,10,0);put16(v,12,0);put32(v,14,checksum);
  put32(v,18,size);put32(v,22,size);put16(v,26,bytes.length);put16(v,28,0);out.set(bytes,30);
 }
 return out;
}
function ending(count,centralSize,offset){
 const out=new Uint8Array(22),v=new DataView(out.buffer);
 put32(v,0,0x06054b50);put16(v,4,0);put16(v,6,0);put16(v,8,count);put16(v,10,count);
 put32(v,12,centralSize);put32(v,16,offset);put16(v,20,0);return out;
}
const text=(name,value)=>({name,blob:new Blob([String(value)],{type:"text/plain;charset=utf-8"})});
export async function buildPublicationWorkZip({items,instructions,manifest,schedule,onProgress}){
 if(!Array.isArray(items)||!items.length||items.length>50)throw Error("The approved job list is not valid.");
 const entries=[
  text("WORK_INSTRUCTIONS.txt",instructions),
  text("APPROVED_WORK_ORDERS.json",JSON.stringify(manifest,null,2)),
  text("APPROVED_PUBLISHING_SCHEDULE.csv",schedule),
  text("WORK_RECEIPTS_TEMPLATE.json",JSON.stringify({
   schema:"ewm-social-work-receipts-v1",
   // Work replaces each entry with its actual confirmed outcome before uploading.
   // No item in this template is a provider receipt yet.
   receipts:items.map(x=>({
    batch_id:x.batch_id,item_id:x.item_id,item_sha256:x.item_sha256,
    action_key:x.action_key,platform:x.platform,
    provider:null,provider_post_id:null,provider_url:null,
    outcome:"held",scheduled_at:null,checked_at:"",
    reason:"Not yet attempted — replace with actual result"
   }))
  },null,2))
 ];
 const originals=new Map(),names=new Map();
 let total=0;
 for(const item of items){
  const sha=String(item.asset_sha256||"").toLowerCase();
  if(!/^[a-f0-9]{64}$/.test(sha))throw Error("An original media fingerprint is missing.");
  if(originals.has(sha))continue;
  if(!item.owner_media_url)throw Error("Original media address is missing.");
  const source=new URL(item.owner_media_url,location.origin);
  if(source.origin!==location.origin)throw Error("Original media is not available through the authenticated business system. Use the three-file handoff instead.");
  onProgress?.("Checking original media "+(originals.size+1)+"…");
  const res=await fetch(source.toString(),{credentials:"same-origin",cache:"no-store"});
  if(res.redirected||!res.ok)throw Error("An approved original could not be retrieved. No complete media pack was made.");
  const claimed=Number(res.headers.get("content-length")||0);
  if(claimed>MAX||total+claimed>MAX)throw Error("Media pack is too large. Use the separate Work handoff files and original media links.");
  const blob=await res.blob();
  total+=blob.size;
  if(blob.size<16||total>MAX)throw Error("A verified original exceeds the safe 250 MB Work ZIP limit.");
  const digest=hex(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()));
  if(digest!==sha)throw Error("Original media fingerprint mismatch. No complete media pack was made.");
  const extension=item.media_type==="video"?".mp4":new URL(item.asset_url).pathname.toLowerCase().endsWith(".jpg")?".jpg":".png";
  const name="media/"+sha+extension;
  originals.set(sha,name);entries.push({name,blob});
 }
 manifest.media_files=Object.fromEntries(originals);
 entries[1]=text("APPROVED_WORK_ORDERS.json",JSON.stringify(manifest,null,2));
 let offset=0,centralSize=0;const blobs=[],directories=[];
 for(const entry of entries){
  const size=entry.blob.size;
  if(size>0xffffffff)throw Error("ZIP size limit exceeded.");
  const checksum=await crc(entry.blob);
  const h=header(entry.name,size,checksum,offset,false),c=header(entry.name,size,checksum,offset,true);
  blobs.push(h,entry.blob);directories.push(c);offset+=h.length+size;centralSize+=c.length;
  if(offset+centralSize>0xffffffff)throw Error("ZIP size limit exceeded.");
 }
 const zipped=new Blob([...blobs,...directories,ending(entries.length,centralSize,offset)],{type:"application/zip"});
 onProgress?.("Work ZIP ready with "+originals.size+" verified original media file(s).");
 return {blob:zipped,mediaCount:originals.size,bytes:zipped.size};
}