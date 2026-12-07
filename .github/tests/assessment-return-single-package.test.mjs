import test from "node:test";
import assert from "node:assert/strict";
import {File as NodeFile} from "node:buffer";
import {deflateRawSync} from "node:zlib";
if(typeof globalThis.File!=="function")globalThis.File=NodeFile;
import {unpackAssessmentZipBytes,resolveAssessmentReturnFiles} from "../../crm/assessment-return-package.mjs";

const enc=new TextEncoder();
function crc32(data){
 let c=0xffffffff;
 for(const b of data){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 return (c^0xffffffff)>>>0;
}
function archive(files,{method=0}={}){
 const locals=[],centres=[];let offset=0;
 for(const [name,body] of files){
  const nameBytes=enc.encode(name),raw=enc.encode(body);
  const compressed=method===8?deflateRawSync(raw):raw;
  const local=new Uint8Array(30+nameBytes.length+compressed.length),lv=new DataView(local.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(8,method,true);
  lv.setUint32(14,crc32(raw),true);lv.setUint32(18,compressed.length,true);lv.setUint32(22,raw.length,true);
  lv.setUint16(26,nameBytes.length,true);
  local.set(nameBytes,30);local.set(compressed,30+nameBytes.length);locals.push(local);
  const central=new Uint8Array(46+nameBytes.length),cv=new DataView(central.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);
  cv.setUint16(10,method,true);cv.setUint32(16,crc32(raw),true);
  cv.setUint32(20,compressed.length,true);cv.setUint32(24,raw.length,true);
  cv.setUint16(28,nameBytes.length,true);cv.setUint32(42,offset,true);
  central.set(nameBytes,46);centres.push(central);offset+=local.length;
 }
 const directorySize=centres.reduce((s,x)=>s+x.length,0);
 const bytes=new Uint8Array(offset+directorySize+22);let i=0;
 for(const part of [...locals,...centres]){bytes.set(part,i);i+=part.length;}
 const view=new DataView(bytes.buffer);
 view.setUint32(i,0x06054b50,true);
 view.setUint16(i+8,files.length,true);view.setUint16(i+10,files.length,true);
 view.setUint32(i+12,directorySize,true);view.setUint32(i+16,offset,true);
 return bytes;
}
const pair=[["Energy_Assessment.pdf","%PDF-1.4\nprivate draft content"],
 ["Evidence_Manifest.json",JSON.stringify({schema:"ewm-chatgpt-assessment-manifest/v1",handoff_id:"test"})]];
const zip=(files=pair,method=0)=>archive(files,{method});
test("one simple stored ZIP selects the same exact PDF and JSON as the separate-file workflow",async()=>{
 const a=zip(),file=new NodeFile([a],"EWM_Assessment_Return.zip",{type:"application/zip"});
 const result=await resolveAssessmentReturnFiles([file]);
 assert.equal(result.ok,true);
 assert.match(result.pdf.name,/\.pdf$/i);
 assert.match(result.manifest.name,/\.json$/i);
 assert.equal((await result.pdf.slice(0,5).text()),"%PDF-");
 const separate=await resolveAssessmentReturnFiles([result.pdf,result.manifest]);
 assert.equal(separate.ok,true);
});
test("corrupt CRC, archive header, extras and unsafe paths are all rejected",async()=>{
 const source=zip(),mutated=source.slice();mutated[55]^=0x01;
 await assert.rejects(()=>unpackAssessmentZipBytes(mutated),/integrity|does not match/);
 const extra=zip([...pair,["other.txt","not allowed"]]);
 await assert.rejects(()=>unpackAssessmentZipBytes(extra),/exactly one PDF and one JSON/);
 const slip=zip([["../report.pdf","%PDF- unsafe"],pair[1]]);
 await assert.rejects(()=>unpackAssessmentZipBytes(slip),/unsafe file name/);
 const duplicate=zip([[ "first.pdf","%PDF- content"],["second.pdf","%PDF- content"]]);
 await assert.rejects(()=>unpackAssessmentZipBytes(duplicate),/matching \.json/);
 const fake=zip([[ "report.pdf","not real pdf"],pair[1]]);
 await assert.rejects(()=>unpackAssessmentZipBytes(fake),/real assessment PDF/);
 const noHeader=source.slice();noHeader[0]=0;
 await assert.rejects(()=>unpackAssessmentZipBytes(noHeader),/file inside|small assessment|file list/);
});
test("rejects excess file count, encrypted or too-large packages, and unknown formats",async()=>{
 const a=zip();
 const encZip=a.slice(),dv=new DataView(encZip.buffer);
 dv.setUint16(6,1,true); // local encrypted flag: unsupported
 const rejected=await resolveAssessmentReturnFiles([new NodeFile([encZip],"x.zip",{type:"application/zip"})]);
 assert.equal(rejected.ok,false);
 const oversize=await resolveAssessmentReturnFiles([new NodeFile([new Uint8Array(950001)],"huge.zip",{type:"application/zip"})]);
 assert.equal(oversize.ok,false);
 assert.equal((await resolveAssessmentReturnFiles([new NodeFile([a],"x.txt",{type:"text/plain"})])).ok,false);
 assert.equal((await resolveAssessmentReturnFiles([])).ok,false);
});
test("compressed two-file ZIP works when raw deflate is supported, otherwise falls back safely",async t=>{
 let supported=true;
 try{new DecompressionStream("deflate-raw");}catch{supported=false;}
 const result=await resolveAssessmentReturnFiles([
  new NodeFile([zip(pair,8)],"EWM_Assessment_Return.zip",{type:"application/zip"})
 ]);
 if(supported){
  assert.equal(result.ok,true);
  assert.equal(await result.pdf.slice(0,5).text(),"%PDF-");
 }else{
  assert.equal(result.ok,false);
  assert.match(result.reason,/separately|cannot open/);
 }
});
