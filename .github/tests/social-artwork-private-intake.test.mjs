import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {matchStudioArtworkFiles,supportedImageFormat,findStudioArtworkInZip} from "../../crm/social/artwork-zip-intake.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const ui=read("../../crm/social/artwork-transfer.mjs");
const html=read("../../crm/social/index.html");
const upload=read("../../functions/api/crm/artwork-staging.ts");
const preview=read("../../functions/api/crm/artwork-preview/[filename].ts");
const format=read("../../crm/social/artwork-transfer.css");
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,2,0,0]);
const sha=x=>createHash("sha256").update(x).digest("hex");
const pack=file=>([...file]);
const candidate={
 source_id:"EWM_B06_07_V96_FEED_CANDIDATE",sha256:sha(png),
 library_path:"/Energy With Mark/Social Media Studio/example.zip",
 asset_member:"ARTWORK/test.png",format:"png",ambiguous_hash:false,hosted:false
};
const crc32=data=>{
 let c=0xffffffff;
 for(const b of data){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 return(c^0xffffffff)>>>0;
};
function makeZip(name,bytes){
 const n=new TextEncoder().encode(name),x=Uint8Array.from(bytes),c=crc32(x);
 const a=new Uint8Array(30+n.length+x.length),v=new DataView(a.buffer);
 v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);
 v.setUint32(14,c,true);v.setUint32(18,x.length,true);v.setUint32(22,x.length,true);
 v.setUint16(26,n.length,true);a.set(n,30);a.set(x,30+n.length);
 const b=new Uint8Array(46+n.length),w=new DataView(b.buffer);
 w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);
 w.setUint32(16,c,true);w.setUint32(20,x.length,true);w.setUint32(24,x.length,true);
 w.setUint16(28,n.length,true);b.set(n,46);
 const out=new Uint8Array(a.length+b.length+22);out.set(a);out.set(b,a.length);
 const z=new DataView(out.buffer),p=a.length+b.length;
 z.setUint32(p,0x06054b50,true);z.setUint16(p+8,1,true);z.setUint16(p+10,1,true);
 z.setUint32(p+12,b.length,true);z.setUint32(p+16,a.length,true);
 return out;
}
const fake=(bytes,name,type="application/zip")=>({name,type,size:bytes.length,
 arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});

test("one original Studio ZIP imports only its exact SHA-matched image without unzipping each picture",async()=>{
 const archive=makeZip("ARTWORK/test.png",png);
 const actual=await findStudioArtworkInZip(fake(archive,"saved-artwork.zip"),[candidate]);
 assert.equal(actual.files.length,1);
 assert.equal(actual.files[0].source.source_id,candidate.source_id);
 assert.equal(actual.files[0].type,"image/png");
 const also=await matchStudioArtworkFiles([fake(archive,"saved-artwork.zip")],[candidate]);
 assert.equal(also.files.length,1);
 assert.equal(also.errors.length,0);
});
test("mismatch, unsafe path and bad CRC are held, not uploaded",async()=>{
 const archive=makeZip("ARTWORK/test.png",png);
 const wrong=await findStudioArtworkInZip(fake(archive,"x.zip"),[{...candidate,sha256:"a".repeat(64)}]);
 assert.equal(wrong.files.length,0);
 assert.match(wrong.errors.join(" "),/fingerprint/);
 const corrupted=archive.slice();corrupted[48]^=0x01;
 const mismatch=await findStudioArtworkInZip(fake(corrupted,"x.zip"),[candidate]);
 assert.equal(mismatch.files.length,0);
 assert.match(mismatch.errors.join(" "),/checksum/);
 const unsafe=makeZip("../bad.png",png);
 await assert.rejects(()=>findStudioArtworkInZip(fake(unsafe,"x.zip"),[candidate]),/unsafe file path/);
 const altered=makeZip("ARTWORK/test.png",Uint8Array.from([...png,9]));
 const other=await findStudioArtworkInZip(fake(altered,"x.zip"),[candidate]);
 assert.equal(other.files.length,0);
});
test("single PNG files can match sources without ZIP and will not match wrong records",async()=>{
 assert.equal(supportedImageFormat(png),"png");
 const direct=await matchStudioArtworkFiles([fake(png,"different-local-name.png","image/png")],[candidate]);
 assert.equal(direct.files.length,1);
 const unrelated=await matchStudioArtworkFiles([fake(png,"other.png","image/png")],[]);
 assert.equal(unrelated.files.length,0);
 assert.equal(unrelated.errors.length,1);
});
test("owner-only R2 source staging checks SHA, original type, identity and storage before marking held",()=>{
 assert.match(upload,/requireOwner/);
 assert.match(upload,/hostname\.toLowerCase\(\)!=="energywithmark\.com\.au"/);
 assert.match(upload,/request\.headers\.get\("origin"\)!==url\.origin/);
 assert.match(upload,/MAX=8\*1024\*1024/);
 assert.match(upload,/digest!==candidate\.sha256/);
 assert.match(upload,/imageFormat\(bytes\)!==candidate\.format/);
 assert.match(upload,/customMetadata:\{source_id:candidate\.source_id,sha256:digest,source_kind:"verified_studio_artwork"/);
 assert.match(upload,/state:"held"/);
 assert.match(upload,/verifyPrivateMedia\(env.EWM_MEDIA,objectKey,proof\)/);
 assert.match(upload,/approved:false,published:false/);
 assert.match(preview,/requireOwner/);
 assert.match(preview,/customMetadata\?\.state!=="held"/);
 assert.match(preview,/cache-control":"private, no-store"/);
 assert.doesNotMatch(upload,/createScheduledPost|approve_batch|publish_post/);
});
test("simple owner UI keeps original media private and all research/rights approval separate",()=>{
 for(const id of ["ewm-artwork-transfer","ewm-artwork-transfer-file",
  "ewm-artwork-transfer-status","ewm-artwork-transfer-submit","ewm-artwork-transfer-list"])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/artwork-transfer\.mjs\?v=20261106-retry1/);
 assert.match(html,/Choose an original artwork ZIP/);
 assert.match(ui,/matchStudioArtworkFiles\(choose\.files,items\)/);
 assert.match(ui,/data\.private_held===true|r\.private_held===true/);
 assert.match(ui,/r\.approved===false&&r\.published===false/);
 assert.match(ui,/No posts will be published/);
 assert.match(format,/min-height:50px/);
 assert.doesNotMatch(ui,/postScheduled|approve_batch|Metricool/);
});
