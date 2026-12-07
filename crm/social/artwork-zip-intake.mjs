// Browser-only extraction of genuine Studio artwork files from their
// original ZIP bundle. Never sends the archive, text files, personal files,
// unrecognised images or a saved source reference to the business system.
const MAX_ZIP=40*1024*1024,MAX_IMAGE=8*1024*1024,MAX_ENTRIES=300;
const decoder=new TextDecoder("utf-8",{fatal:true});
const hex=bytes=>[...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
const u16=(v,p)=>v.getUint16(p,true),u32=(v,p)=>v.getUint32(p,true);
export const supportedImageFormat=bytes=>{
 if(bytes.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return "png";
 if(bytes.length>=64&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return "jpg";
 return null;
};
function crc32(bytes){
 let c=0xffffffff;
 for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 return(c^0xffffffff)>>>0;
}
async function inflateRaw(compressed,max){
 if(typeof DecompressionStream!=="function")
  throw Error("This browser cannot unpack ZIP images safely. Use the original PNG files instead.");
 let reader;
 try{
  reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts=[];let size=0;
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>max)throw Error("An artwork file exceeded the 8 MB safe limit.");
   parts.push(value);
  }
  const out=new Uint8Array(size);let offset=0;
  for(const part of parts){out.set(part,offset);offset+=part.byteLength;}
  return out;
 }catch(e){
  if(e instanceof Error&&/safe limit|cannot unpack/.test(e.message))throw e;
  throw Error("The compressed artwork cannot be opened here. Extract the original PNG files first.");
 }finally{
  if(reader){try{await reader.cancel()}catch{}try{reader.releaseLock()}catch{}}
 }
}
const safeEntry=name=>
 name&&name.length<=250&&!name.includes("\\")&&!name.startsWith("/")&&
 !name.includes("..")&&!/[\x00-\x1f]/.test(name);
async function sha256(bytes){
 if(!globalThis.crypto?.subtle?.digest)throw Error("This browser cannot verify artwork fingerprints.");
 return hex(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes)));
}
export async function findStudioArtworkInZip(file,candidates){
 if(!file||!Number.isFinite(file.size)||file.size<98||file.size>MAX_ZIP||!/\.zip$/i.test(file.name||""))
  throw Error("Choose an original Studio ZIP package under 40 MB.");
 const buf=new Uint8Array(await file.arrayBuffer()),view=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
 let e=-1;
 for(let i=buf.length-22;i>=Math.max(0,buf.length-22-65535);i--){
  if(u32(view,i)===0x06054b50&&i+22+u16(view,i+20)===buf.length){e=i;break;}
 }
 if(e<0||u16(view,e+4)!==0||u16(view,e+6)!==0||
    u16(view,e+8)!==u16(view,e+10)||u16(view,e+10)>MAX_ENTRIES)
  throw Error("The artwork ZIP is incomplete or uses an unsupported format.");
 const count=u16(view,e+10),start=u32(view,e+16),length=u32(view,e+12);
 if(start===0xffffffff||length===0xffffffff||start+length>e)
  throw Error("The original Studio ZIP uses an unsupported directory.");
 const expected=new Map();
 for(const c of candidates||[]){
  if(c.ambiguous_hash||c.hosted||!/^[a-f0-9]{64}$/i.test(c.sha256||""))continue;
  const member=c.asset_member||String(c.library_path||"").split("/").pop();
  if(!member||!safeEntry(member))continue;
  if(!expected.has(member))expected.set(member,[]);
  expected.get(member).push(c);
 }
 let pos=start,matched=0;const files=[],errors=[],seen=new Set();
 for(let index=0;index<count;index++){
  if(pos+46>start+length||u32(view,pos)!==0x02014b50)
   throw Error("The artwork ZIP file list is damaged.");
  const flags=u16(view,pos+8),method=u16(view,pos+10),crc=u32(view,pos+16);
  const compressedSize=u32(view,pos+20),originalSize=u32(view,pos+24);
  const nameLen=u16(view,pos+28),extraLen=u16(view,pos+30),commentLen=u16(view,pos+32);
  const disk=u16(view,pos+34),external=u32(view,pos+38),local=u32(view,pos+42);
  const end=pos+46+nameLen+extraLen+commentLen;
  if(end>start+length||disk!==0||compressedSize===0xffffffff||originalSize===0xffffffff)
   throw Error("The ZIP contains unsupported file records.");
  const member=decoder.decode(buf.subarray(pos+46,pos+46+nameLen));
  pos=end;
  if(!safeEntry(member)||(external>>>16&0xf000)===0xa000)
   throw Error("The ZIP contains an unsafe file path.");
  const targets=expected.get(member);
  if(!targets)continue;
  if(seen.has(member)){errors.push(member+": duplicate file name. Held.");continue;}
  seen.add(member);
  if(originalSize<24||originalSize>MAX_IMAGE||!([0,8].includes(method))||
     (flags&1)!==0||(flags&0x40)!==0||local+30>start||u32(view,local)!==0x04034b50){
   errors.push(member+": protected or oversized image. Held.");continue;
  }
  const ln=u16(view,local+26),le=u16(view,local+28);
  const lName=buf.subarray(local+30,local+30+ln);
  const cName=buf.subarray(pos-(46+nameLen+extraLen+commentLen)+46,pos-(46+nameLen+extraLen+commentLen)+46+nameLen);
  const dataAt=local+30+ln+le;
  if(ln!==nameLen||hex(lName)!==hex(cName)||u16(view,local+8)!==method||
     dataAt+compressedSize>start){
   errors.push(member+": conflicting ZIP data. Held.");continue;
  }
  let bytes;
  try{
   const compressed=buf.subarray(dataAt,dataAt+compressedSize);
   bytes=method===0?compressed:await inflateRaw(compressed,MAX_IMAGE);
  }catch(error){errors.push(member+": "+(error instanceof Error?error.message:"Could not unpack image"));continue;}
  if(bytes.length!==originalSize||(method===0&&compressedSize!==originalSize)||crc32(bytes)!==crc){
   errors.push(member+": damaged image checksum. Held.");continue;
  }
  const actualFormat=supportedImageFormat(bytes);
  if(!actualFormat){errors.push(member+": not a genuine PNG or JPEG. Held.");continue;}
  const digest=await sha256(bytes);
  const source=targets.find(c=>c.sha256===digest&&c.format===actualFormat);
  if(!source){errors.push(member+": fingerprint does not match the saved Studio source. Held.");continue;}
  files.push({source,bytes:new Uint8Array(bytes),type:actualFormat==="png"?"image/png":"image/jpeg"});
  matched++;
 }
 if(pos!==start+length)throw Error("The ZIP directory contains unexpected extra records.");
 return {files,errors,matched};
}
export async function matchStudioArtworkFiles(fileList,candidates){
 const results=[],errors=[];
 for(const file of [...(fileList||[])].slice(0,12)){
  try{
   if(/\.zip$/i.test(file.name||"")){
    const value=await findStudioArtworkInZip(file,candidates);
    results.push(...value.files);errors.push(...value.errors);
    continue;
   }
   if(!/\.(png|jpe?g)$/i.test(file.name||"")||file.size<24||file.size>MAX_IMAGE)
    throw Error("Choose original PNG/JPEG images or a Studio ZIP.");
   const bytes=new Uint8Array(await file.arrayBuffer()),fmt=supportedImageFormat(bytes);
   if(!fmt)throw Error("Not a real PNG or JPEG file.");
   const digest=await sha256(bytes);
   const matches=(candidates||[]).filter(c=>!c.hosted&&!c.ambiguous_hash&&c.sha256===digest&&c.format===fmt);
   if(matches.length!==1)throw Error("No unique current Studio source matches this artwork.");
   results.push({source:matches[0],bytes,type:fmt==="png"?"image/png":"image/jpeg"});
  }catch(error){errors.push(file.name+": "+(error instanceof Error?error.message:"File could not be checked"));}
 }
 const unique=new Map();
 for(const result of results)unique.set(result.source.source_id,result);
 return {files:[...unique.values()].slice(0,20),errors};
}
