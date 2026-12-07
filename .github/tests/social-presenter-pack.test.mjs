import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildPresenterVideoPack,validateVideoPack} from "../../crm/social/presenter-pack.mjs";
const file=(name,data)=>{
 const b=new Blob([data]);
 Object.defineProperty(b,"name",{value:name});
 return b;
};
test("raw presenter ZIP contains original video bytes and editing instructions, held only",async()=>{
 const files=[file("take one.mp4",Uint8Array.from([0,0,0,24,102,116,121,112])),
              file("../take one.mp4",Uint8Array.from([1,2,3,4,5,6]))];
 const value=await buildPresenterVideoPack({files,filmingBrief:"FILMING TEST",editingInstructions:"HELD FOR OWNER REVIEW"});
 assert.equal(value.clipCount,2);
 assert.equal(value.status,"prepared_on_this_device_not_uploaded");
 assert.equal(value.manifest.files.length,2);
 assert.notEqual(value.manifest.files[0].path,value.manifest.files[1].path);
 assert.ok(value.manifest.files.every(x=>x.path.startsWith("raw/")&&!x.path.includes("..")));
 const bytes=new Uint8Array(await value.blob.arrayBuffer()),v=new DataView(bytes.buffer);
 const found=new Map();let offset=0;
 while(offset+30<bytes.length && v.getUint32(offset,true)===0x04034b50){
  const n=v.getUint16(offset+26,true),len=v.getUint32(offset+18,true);
  const name=new TextDecoder().decode(bytes.subarray(offset+30,offset+30+n));
  found.set(name,bytes.slice(offset+30+n,offset+30+n+len));
  offset+=30+n+len;
 }
 assert.equal(found.size,6);
 assert.equal(v.getUint32(offset,true),0x02014b50);
 assert.equal(v.getUint32(bytes.byteLength-22,true),0x06054b50);
 assert.deepEqual([...found.get(value.manifest.files[0].path)],[0,0,0,24,102,116,121,112]);
 assert.deepEqual([...found.get(value.manifest.files[1].path)],[1,2,3,4,5,6]);
 assert.match(new TextDecoder().decode(found.get("EDIT_INSTRUCTIONS.txt")),/HELD FOR OWNER REVIEW/);
 assert.match(new TextDecoder().decode(found.get("FILMING_BRIEF.txt")),/FILMING TEST/);
 assert.match(new TextDecoder().decode(found.get("MANIFEST.json")),/not_uploaded_to_chatgpt/);
});
test("oversized, empty, wrong-type, missing-instructions and excessive files are held",async()=>{
 assert.equal(validateVideoPack([]).ok,false);
 assert.equal(validateVideoPack([file("wrong.csv","test")]).ok,false);
 assert.equal(validateVideoPack([file("blank.mp4",new Uint8Array())]).ok,false);
 assert.equal(validateVideoPack(Array(11).fill(file("take.mp4","x"))).ok,false);
 assert.equal(validateVideoPack([{name:"big.mov",size:351*1024*1024,stream(){}}]).ok,false);
 await assert.rejects(buildPresenterVideoPack({files:[file("take.mp4","data")],editingInstructions:""}),/Create the editing instructions/);
});
test("ZIP assembly is local with no network, CRM writes or platform publishing",()=>{
 const js=readFileSync(new URL("../../crm/social/presenter-pack.mjs",import.meta.url),"utf8");
 assert.doesNotMatch(js,/\bfetch\s*\(|\bXMLHttpRequest\b|\.put\s*\(|\bDB\.prepare\b|\bpublish\b\s*\(/);
 assert.match(js,/new Blob\(\[\.\.\.parts,\.\.\.central/);
 const ui=readFileSync(new URL("../../crm/social/index.html",import.meta.url),"utf8");
 const script=readFileSync(new URL("../../crm/social/owner-studio.mjs",import.meta.url),"utf8");
 assert.match(ui,/studio-pack-download/);
 assert.match(ui,/studio-pack-status/);
 assert.match(ui,/one complete ZIP/);
 assert.match(script,/buildPresenterVideoPack/);
 assert.match(script,/No footage was uploaded or edited/);
});
