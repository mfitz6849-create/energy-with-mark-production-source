// The browser unpacks ONE tightly bounded ZIP containing exactly the existing
// finished assessment PDF and matching JSON manifest. No external libraries,
// network requests, server storage, approval or customer contact are involved.
// The protected assessment-report API remains the authority for all source,
// customer permission, matching handoff and PDF integrity checks.
import {selectAssessmentReturnPair} from "./assessment-return-pair.mjs";

const MAX_ARCHIVE=950000,MAX_PDF=700000,MAX_JSON=40000;
const textDecoder=new TextDecoder("utf-8",{fatal:true});
const simpleName=/^[A-Za-z0-9][A-Za-z0-9._() -]{0,99}$/;
const goodZipType=new Set(["application/zip","application/x-zip-compressed",""]);
const fail=message=>{throw Error(message);};
const u16=(v,p)=>v.getUint16(p,true);
const u32=(v,p)=>v.getUint32(p,true);
const eq=(a,b)=>a.length===b.length&&a.every((n,i)=>n===b[i]);
function crc32(data){
 let crc=0xffffffff;
 for(const b of data){
  crc^=b;
  for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 return (crc^0xffffffff)>>>0;
}
async function inflateLimited(compressed,max){
 if(typeof DecompressionStream!=="function")
  fail("This browser cannot open the package safely. Select the PDF and JSON files separately.");
 let reader;
 try{
  reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks=[];let size=0;
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>max)fail("The package contains an oversized report or evidence file.");
   chunks.push(value);
  }
  const out=new Uint8Array(size);let pos=0;
  for(const part of chunks){out.set(part,pos);pos+=part.byteLength;}
  return out;
 }catch(error){
  if(error instanceof Error&&(/cannot open|oversized/.test(error.message)))throw error;
  fail("The package could not be safely unpacked. Select the PDF and JSON files separately.");
 }finally{
  if(reader){try{await reader.cancel()}catch{}try{reader.releaseLock()}catch{}}
 }
}
export async function unpackAssessmentZipBytes(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<98||bytes.byteLength>MAX_ARCHIVE)
  fail("The assessment package is missing or too large. It must contain only the PDF and JSON evidence file.");
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 // Only ordinary single-disk ZIP files with two entries. Never ZIP64, encrypted
 // files, external paths, symlinks, directory entries or nested archives.
 let eocd=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-22-65535);i--){
  if(u32(view,i)===0x06054b50&&i+22+u16(view,i+20)===bytes.length){eocd=i;break;}
 }
 if(eocd<0)fail("This is not a complete ZIP package. Download it again or select the two files.");
 if(u16(view,eocd+4)!==0||u16(view,eocd+6)!==0||
    u16(view,eocd+8)!==2||u16(view,eocd+10)!==2)
  fail("The package must contain exactly one PDF and one JSON evidence file.");
 const directorySize=u32(view,eocd+12),directoryOffset=u32(view,eocd+16);
 if(directorySize===0xffffffff||directoryOffset===0xffffffff||
    directoryOffset+directorySize>eocd)fail("This archive format is not supported.");
 const found=[];let offset=directoryOffset;
 for(let i=0;i<2;i++){
  if(offset+46>eocd||u32(view,offset)!==0x02014b50)
   fail("The package's file list is damaged.");
  const flags=u16(view,offset+8),method=u16(view,offset+10),crc=u32(view,offset+16);
  const compressedSize=u32(view,offset+20),originalSize=u32(view,offset+24);
  const nameLen=u16(view,offset+28),extraLen=u16(view,offset+30),commentLen=u16(view,offset+32);
  const disk=u16(view,offset+34),external=u32(view,offset+38),localOffset=u32(view,offset+42);
  const next=offset+46+nameLen+extraLen+commentLen;
  if(next>directoryOffset+directorySize||disk!==0||(flags&1)!==0||(flags&0x40)!==0||
     ![0,8].includes(method)||compressedSize===0xffffffff||originalSize===0xffffffff)
   fail("This package has unsupported or protected contents.");
  const fileName=textDecoder.decode(bytes.subarray(offset+46,offset+46+nameLen));
  if(!simpleName.test(fileName)||fileName==="."||fileName===".."||
     fileName.includes("..")||fileName.startsWith(".")||/\.(?:zip|exe|js|html)$/i.test(fileName)||
     (external>>>16&0xf000)===0xa000)
   fail("The package includes an unsafe file name or type.");
  const pdf=/\.pdf$/i.test(fileName),json=/\.json$/i.test(fileName);
  const max=pdf?MAX_PDF:json?MAX_JSON:0;
  if(!max||originalSize<6||originalSize>max||compressedSize>MAX_ARCHIVE||
     localOffset+30>directoryOffset||u32(view,localOffset)!==0x04034b50)
   fail("The package must contain one small assessment PDF and one matching JSON evidence file.");
  const localFlags=u16(view,localOffset+6),localMethod=u16(view,localOffset+8);
  const localNameLen=u16(view,localOffset+26),localExtraLen=u16(view,localOffset+28);
  const localName=bytes.subarray(localOffset+30,localOffset+30+localNameLen);
  const nameBytes=bytes.subarray(offset+46,offset+46+nameLen);
  const dataStart=localOffset+30+localNameLen+localExtraLen;
  if((localFlags&1)!==0||localMethod!==method||!eq(localName,nameBytes)||
     dataStart+compressedSize>directoryOffset)
   fail("The report file inside the package does not match its file list.");
  const raw=bytes.subarray(dataStart,dataStart+compressedSize);
  const plain=method===0?raw:await inflateLimited(raw,max);
  if(plain.byteLength!==originalSize||crc32(plain)!==crc||
     (method===0&&compressedSize!==originalSize))
   fail("The assessment package failed its integrity check.");
  found.push(new File([plain],fileName,{type:pdf?"application/pdf":"application/json"}));
  offset=next;
 }
 if(offset!==directoryOffset+directorySize)
  fail("The assessment package contains extra records.");
 const pair=selectAssessmentReturnPair(found);
 if(!pair.ok)fail(pair.reason);
 if((await pair.pdf.slice(0,5).text())!=="%PDF-")
  fail("The archive does not contain a real assessment PDF.");
 return pair;
}
export async function resolveAssessmentReturnFiles(files){
 const items=Array.from(files||[]);
 if(items.length===2)return selectAssessmentReturnPair(items);
 if(items.length!==1)return {ok:false,reason:"Choose one assessment ZIP package, or the finished PDF and JSON files together."};
 const archive=items[0];
 if(!archive||!/\.zip$/i.test(String(archive.name||"")))
  return {ok:false,reason:"Choose an assessment ZIP package, or the PDF and JSON files together."};
 if(!goodZipType.has(archive.type)||!Number.isFinite(archive.size)||
    archive.size<98||archive.size>MAX_ARCHIVE)
  return {ok:false,reason:"The ZIP package is missing, too large or unsupported. Choose the PDF and JSON separately."};
 try{
  return await unpackAssessmentZipBytes(new Uint8Array(await archive.arrayBuffer()));
 }catch(error){
  return {ok:false,reason:error instanceof Error?error.message:"The assessment package could not be opened."};
 }
}
