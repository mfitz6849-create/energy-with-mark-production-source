// Owner-only, private chunked presenter footage intake. Never approves or publishes media.
import {requireOwner, type Env} from "../../_auth";
type MediaEnv=Env&{EWM_MEDIA?:R2Bucket};
const PREFIX="presenter/footage/v1/",PART=4*1024*1024,MAX_FILE=160*1024*1024,MAX_TOTAL=1024*1024*1024;
const HEADERS={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:HEADERS});
const uuid=(s:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s);
const digestValid=(s:string)=>/^[a-f0-9]{64}$/.test(s);
const partKey=(id:string,i:number)=>PREFIX+"parts/"+id+"/"+String(i).padStart(3,"0");
const manifestKey=(id:string)=>PREFIX+"manifests/"+id+".json";
const toHex=(data:ArrayBuffer)=>Array.from(new Uint8Array(data),x=>x.toString(16).padStart(2,"0")).join("");
async function owner(r:Request,e:MediaEnv){return new URL(r.url).hostname.toLowerCase()==="energywithmark.com.au"&&Boolean(await requireOwner(r,e));}
async function manifests(bucket:R2Bucket){
 const listed=await bucket.list({prefix:PREFIX+"manifests/",limit:300});
 if(listed.truncated)return {items:[] as any[],bytes:0,unknown:true};
 const items:any[]=[];let bytes=0;
 for(const object of listed.objects){
  const result=await bucket.get(object.key);if(!result)continue;
  try{const x=await result.json() as any;
   if(uuid(String(x.id||""))&&Number.isSafeInteger(x.bytes)&&x.bytes>0){items.push(x);bytes+=x.bytes;}
  }catch{}
 }
 items.sort((a,b)=>String(b.received_at).localeCompare(String(a.received_at)));
 return {items,bytes,unknown:false};
}
export const onRequestGet:PagesFunction<MediaEnv>=async({request,env})=>{
 if(!await owner(request,env))return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({configured:false,items:[],reason:"Private media storage is not connected in Production."});
 try{
  const u=new URL(request.url),id=u.searchParams.get("id")||"",index=u.searchParams.get("part");
  if(id||index!==null){
   if(!uuid(id)||index===null||!/^(0|[1-9]\d?)$/.test(index))return json({error:"Invalid private video reference."},400);
   const manifest=await env.EWM_MEDIA.get(manifestKey(id));
   if(!manifest)return json({error:"Video is not verified as received."},404);
   const info=await manifest.json() as any,i=Number(index);
   if(i>=info.parts)return json({error:"Invalid video part."},404);
   const part=await env.EWM_MEDIA.get(partKey(id,i));
   if(!part)return json({error:"A video part is missing."},503);
   return new Response(part.body,{headers:{...HEADERS,"content-type":"application/octet-stream","content-length":String(part.size)}});
  }
  const saved=await manifests(env.EWM_MEDIA);
  return json({configured:true,items:saved.items.slice(0,40),bytes_used:saved.bytes,capacity_unknown:saved.unknown,
   upload_limit_bytes:MAX_FILE,note:"Private storage only; nothing has been edited, approved, scheduled or published."});
 }catch{return json({error:"Could not verify private video records."},503);}
};
export const onRequestPost:PagesFunction<MediaEnv>=async({request,env})=>{
 if(!await owner(request,env))return json({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Upload from the owner Social Media page."},403);
 if(!env.EWM_MEDIA)return json({error:"Private media storage is unavailable."},503);
 const id=String(request.headers.get("x-ewm-footage-id")||"").toLowerCase();
 const kind=String(request.headers.get("x-ewm-footage-kind")||"");
 const stage=String(request.headers.get("x-ewm-footage-stage")||"");
 const name=String(request.headers.get("x-ewm-footage-name")||"").trim();
 const bytes=Number(request.headers.get("x-ewm-footage-bytes")),parts=Number(request.headers.get("x-ewm-footage-parts"));
 const format=/\.mp4$/i.test(name)?"mp4":/\.mov$/i.test(name)?"mov":/\.webm$/i.test(name)?"webm":"";
 if(!uuid(id)||!["raw","finished"].includes(kind)||name.length<5||name.length>140||
   /[\/\\\r\n\x00-\x1f]/.test(name)||!format||!Number.isSafeInteger(bytes)||bytes<16||bytes>MAX_FILE||
   !Number.isInteger(parts)||parts!==Math.ceil(bytes/PART))
  return json({error:"Choose a valid MP4, MOV or WebM, up to 160 MB."},400);
 try{
  const bucket=env.EWM_MEDIA,existing=await bucket.get(manifestKey(id));
  if(existing){
   const saved=await existing.json() as any;
   if(saved.bytes===bytes&&saved.name===name&&saved.kind===kind&&saved.parts===parts)
    return json({ok:true,already_received:true,id,status:saved.status});
   return json({error:"A conflicting video already uses this upload ID."},409);
  }
  if(stage==="part"){
   const i=Number(request.headers.get("x-ewm-footage-index"));
   const checksum=String(request.headers.get("x-ewm-chunk-sha256")||"").toLowerCase();
   if(!Number.isInteger(i)||i<0||i>=parts||!digestValid(checksum))return json({error:"Invalid video part."},400);
   if((request.headers.get("content-type")||"").split(";")[0]!=="application/octet-stream")return json({error:"Upload must be a binary video part."},415);
   const partBytes=i===parts-1?bytes-PART*(parts-1):PART;
   const old=await bucket.head(partKey(id,i));
   if(old){if(old.size===partBytes&&old.customMetadata?.sha256===checksum)return json({ok:true,part:i,already_stored:true});
    return json({error:"Conflicting stored part; nothing overwritten."},409);}
   if(!request.body)return json({error:"Empty video part."},400);
   const reader=request.body.getReader(),chunks:Uint8Array[]=[];let length=0;
   try{while(true){const next=await reader.read();if(next.done)break;
     length+=next.value.byteLength;if(length>PART){await reader.cancel();return json({error:"Part exceeds 4 MB."},413);}chunks.push(next.value);
   }}finally{reader.releaseLock();}
   if(length!==partBytes)return json({error:"Incomplete part; retry upload."},400);
   const data=new Uint8Array(length);let offset=0;
   for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}
   if(i===0){
    const mp4=String.fromCharCode(...data.slice(4,8))==="ftyp";
    const webm=data[0]===0x1a&&data[1]===0x45&&data[2]===0xdf&&data[3]===0xa3;
    if(format==="webm"?!webm:!mp4)return json({error:"File header does not match video extension."},415);
   }
   const actual=toHex(await crypto.subtle.digest("SHA-256",data));
   if(actual!==checksum)return json({error:"Video part checksum mismatch."},409);
   await bucket.put(partKey(id,i),data.buffer,{httpMetadata:{contentType:"application/octet-stream"},
    customMetadata:{sha256:actual,bytes:String(length),state:"private_raw_intake"}});
   return json({ok:true,part:i});
  }
  if(stage!=="finish")return json({error:"Unknown upload action."},400);
  const used=await manifests(bucket);
  if(used.unknown||used.bytes+bytes>MAX_TOTAL)return json({error:"Private video storage capacity reached; no new video accepted."},507);
  let received=0;
  for(let i=0;i<parts;i++){
   const p=await bucket.head(partKey(id,i)),expected=i===parts-1?bytes-PART*(parts-1):PART;
   if(!p||p.size!==expected||!digestValid(String(p.customMetadata?.sha256||"")))
    return json({error:"Video incomplete or unverified. Nothing submitted for review."},409);
   received+=p.size;
  }
  if(received!==bytes)return json({error:"Stored video size mismatch."},409);
  const manifest={id,kind,name,bytes,parts,format,received_at:new Date().toISOString(),
   status:kind==="raw"?"raw_received_awaiting_edit":"finished_received_awaiting_qa",
   approval:false,publishing_authorized:false,published:false};
  await bucket.put(manifestKey(id),JSON.stringify(manifest),{
   httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"},customMetadata:{state:"held",kind}});
  return json({ok:true,id,status:manifest.status,bytes},201);
 }catch{return json({error:"Private upload could not complete. Existing files remain unchanged."},503);}
};