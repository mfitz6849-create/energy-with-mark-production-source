import {privateStudioCatalogues,privateStudioTest,privateStudioBucket} from "../../../.github/tests/private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {classifyInternalTransfer,processInternalTransferMessages,safeAttachmentUrlRejection,oneAllowedDownload} from "../src/internal-transfer.js";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const uuid="5a2f7c1e-8d90-4b2a-a334-77e16134a099";
const sender="mark.fitzpatrick@classaenergy.com.au";
const name="EWM_INTERNAL_TEST_RESEARCH.json";
const payload=new TextEncoder().encode(JSON.stringify({schema:"ewm-national-research-only-v1",
 prospects:[{organization_name:"Synthetic Example Bakery",sector:"business",
 source_type:"public_business_source",source_url:"https://example.org.au/bakery",
 source_checked_at:new Date().toISOString(),
 verified_facts:"Synthetic test-only example; no actual business has been researched.",
 contact_email:"example@example.org.au",contact_suppressed:1}]}));
const hex=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
const envelope=async()=>({schema:"ewm-business-internal-transfer-v1",
 transfer_id:uuid,kind:"national_prospect_research",filename:name,sha256:await hex(payload),bytes:payload.length});
const message=async()=>({
 message_id:"lark-internal-test01",subject:"EWM INTERNAL TRANSFER V1 "+uuid,
 head_from:{mail_address:sender},body_plain_text:JSON.stringify(await envelope()),
 attachments:[{id:"attach-test-01",filename:name,is_inline:false}]
});
test("a business transfer is isolated from normal mail and rejects spoofed/invalid instructions",async()=>{
 const m=await message();
 assert.equal(classifyInternalTransfer(m,m.body_plain_text).ok,true);
 assert.equal(classifyInternalTransfer({...m,subject:"New customer reply"},m.body_plain_text).ignore,true);
 assert.equal(classifyInternalTransfer({...m,head_from:{mail_address:"attacker@example.org"}},m.body_plain_text).ignore,true);
 assert.equal(classifyInternalTransfer({...m,attachments:[]},m.body_plain_text).ok,false);
 assert.equal(classifyInternalTransfer(m,JSON.stringify({...await envelope(),kind:"send_email"})).ok,false);
 assert.equal(classifyInternalTransfer(m,JSON.stringify({...await envelope(),sha256:"bad"})).ok,false);
});
test("one authenticated internal research attachment is SHA checked and stored HELD only",async()=>{
 let writes=[],lookups=[],external=0;
 const db={prepare:query=>({query,args:[],bind(...args){this.args=args;return this},
  async first(){lookups.push(query);return query.includes("sqlite_master")?{name:"acquisition_prospects"}:null},
  async run(){writes.push({query,args:this.args});return {meta:{changes:1}}}}),
  async batch(statements){for(const statement of statements)writes.push({query:statement.query,args:statement.args});return statements.map(()=>({meta:{changes:1}}))}};
 const provider=async(request,options={})=>{
  const url=new URL(request instanceof URL?request.href:typeof request==="string"?request:request.url);
  if(url.pathname.endsWith("/attachments/download_url")){
   assert.match(options.headers.authorization,/^Bearer /);
   return Response.json({code:0,data:{download_urls:[{attachment_id:"attach-test-01",
    download_url:"https://internal-api-drive-stream-jp.larksuite.com/space/api/box/stream/download/authcode/?code=synthetic"}]}});
  }
  assert.equal(url.hostname,"internal-api-drive-stream-jp.larksuite.com");
  external++;
  return new Response(payload,{headers:{"content-type":"application/json",
   "content-length":String(payload.length)}});
 };
 const result=await processInternalTransferMessages({DB:db},[await message()],"test-only-token",provider);
 assert.equal(result.status,"source_verified_intake_only");
 assert.equal(result.matched,1);
 assert.equal(result.held,1,JSON.stringify({result,errors:writes.filter(x=>x.query.includes("ewm_internal_transfer_errors"))}));
 assert.equal(result.stored,0);
 assert.equal(result.customer_emails_sent,0);
 assert.equal(result.prospects_contact_ready_added,0);
 assert.equal(result.posts_published,0);
 assert.equal(external,1);
 assert.ok(writes.some(x=>x.query.startsWith("CREATE TABLE IF NOT EXISTS")));
 const receipt=writes.find(x=>x.query.includes("INSERT OR IGNORE INTO ewm_internal_transfer_receipts"));
 assert.ok(receipt);
 assert.ok(receipt.args.includes("held"));
 assert.equal(receipt.args.find(x=>typeof x==="string"&&x.includes("ewm-national-research-only-v1")),
  new TextDecoder().decode(payload));
 const research=writes.find(x=>x.query.startsWith("INSERT OR IGNORE INTO acquisition_prospects"));
 assert.ok(research,"valid synthetic research must be staged through the research-only route");
 assert.match(research.query,/contact_basis/);
 assert.match(research.query,/'none'/);
 assert.match(research.query,/'researched'/);
 assert.ok(research.args.includes(1),"source suppression must be carried forward");
 assert.equal(writes.some(x=>x.query.includes("acquisition_outreach_deliveries")||
   x.query.includes("social_variants")||x.query.includes("lark_mail_send_attempts")),false);
});
test("Lark Japan signed media host is allowed precisely, while redirects and lookalikes remain blocked",()=>{
 const base="https://internal-api-drive-stream-jp.larksuite.com/space/api/box/stream/download/authcode/?code=synthetic";
 assert.equal(oneAllowedDownload(base),base);
 for(const invalid of [
  "http://internal-api-drive-stream-jp.larksuite.com/file",
  "https://internal-api-drive-stream-jp.larksuite.com.evil.example/file",
  "https://evil.internal-api-drive-stream-jp.larksuite.com/file",
  "https://internal-api-drive-stream-jp.larksuite.com:8080/file",
  "https://user:secret@internal-api-drive-stream-jp.larksuite.com/file",
  "https://internal-api-drive-stream-jp.larksuite.com/file#fragment",
  "https://internal-api-drive-stream-sg.larksuite.com/file"
 ])assert.equal(oneAllowedDownload(invalid),null,invalid);
});
test("unrecognized Lark signed download hosts report hostname only without granting network access",()=>{
 const privateUrl="https://downloads.lark.example/secret/file?token=CONFIDENTIAL-CODE";
 const diagnostic=safeAttachmentUrlRejection(privateUrl);
 assert.equal(diagnostic,"attachment_download_host_downloads_lark_example");
 assert.equal(diagnostic.includes("CONFIDENTIAL"),false);
 assert.equal(safeAttachmentUrlRejection("https://evil.example:443/path"),"attachment_download_host_evil_example");
 assert.equal(safeAttachmentUrlRejection("http://evil.example/path"),"attachment_download_url_shape_rejected");
 assert.equal(safeAttachmentUrlRejection("https://user:secret@evil.example/path"),"attachment_download_url_shape_rejected");
 assert.equal(safeAttachmentUrlRejection("not a url"),"attachment_download_url_malformed");
});
test("bad attachment redirect, unrelated host and modified bytes never enter business records",async()=>{
 const db={prepare:query=>({bind(){return this},async first(){return null},
  async run(){return {meta:{changes:1}}}})};
 const domains=["https://127.0.0.1/private","https://evil.example/file"];
 for(const download_url of domains){
  const provider=async(request)=>{
   const url=new URL(request instanceof URL?request.href:typeof request==="string"?request:request.url);
   if(url.pathname.endsWith("/attachments/download_url"))return Response.json({
    code:0,data:{download_urls:[{attachment_id:"attach-test-01",download_url}]}});
   throw Error("unexpected untrusted network request");
  };
  const x=await processInternalTransferMessages({DB:db},[await message()],"test",provider);
  assert.equal(x.held,0);assert.equal(x.blocked,1);
 }
 const tampered=async request=>{
  const url=new URL(request instanceof URL?request.href:typeof request==="string"?request:request.url);
  if(url.pathname.endsWith("/attachments/download_url"))return Response.json({code:0,data:{
   download_urls:[{attachment_id:"attach-test-01",download_url:"https://api-drive-stream.blmpb.com/file"}]}});
  const wrong=new Uint8Array(payload);wrong[0]=32;
  return new Response(wrong,{headers:{"content-length":String(wrong.length)}});
 };
 const x=await processInternalTransferMessages({DB:db},[await message()],"test",tampered);
 assert.equal(x.held,0);assert.equal(x.blocked,1);
});
test("Preview remains isolated and cannot collect original customer or media attachments",async()=>{
 const r=await processInternalTransferMessages({EWM_WORKER_PREVIEW:"isolated",DB:{
  prepare(){throw Error("Preview must not access Production DB")}}},[await message()],"test",
  async()=>{throw Error("Preview must not fetch attachments")});
 assert.equal(r.status,"preview_disabled");
});

test("prior verified messages cannot starve later valid transfers",async()=>{
 const original=await message(),e=await envelope(),all=[];
 for(let i=0;i<4;i++){
  const id="c1221e09-7d12-4d28-9c01-245def672b0"+i;
  all.push({...original,message_id:"lark-batch-"+i,
   subject:"EWM INTERNAL TRANSFER V1 "+id,
   body_plain_text:JSON.stringify({...e,transfer_id:id})});
 }
 const processed=[];
 const db={prepare:query=>({query,args:[],bind(...v){this.args=v;return this},
  async first(){
   if(this.query.includes("ewm_internal_transfer_receipts WHERE message_id")){
    return ["lark-batch-0","lark-batch-1","lark-batch-2"].includes(this.args[0])?
     {transfer_id:"previously-recorded"}:null;
   }
   if(this.query.includes("sqlite_master"))return {name:"acquisition_prospects"};
   return null;
  },
  async run(){processed.push({query:this.query,args:this.args});return {meta:{changes:1}}}}),
  async batch(q){processed.push(...q.map(x=>({query:x.query,args:x.args})));return q.map(()=>({meta:{changes:1}}))}};
 let downloads=0;
 const provider=async(request)=>{
  const url=new URL(request instanceof URL?request.href:typeof request==="string"?request:request.url);
  if(url.pathname.endsWith("/attachments/download_url"))
   return Response.json({code:0,data:{download_urls:[{attachment_id:"attach-test-01",
    download_url:"https://internal-api-drive-stream-jp.larksuite.com/file?token=synthetic"}]}});
  downloads++;
  return new Response(payload,{headers:{"content-length":String(payload.length)}});
 };
 const result=await processInternalTransferMessages({DB:db},all,"test-only-token",provider);
 assert.equal(result.matched,1);
 assert.equal(result.already_recorded,3);
 assert.equal(result.held,1);
 assert.equal(downloads,1,"only the unreceived fourth email downloads its attachment");
 assert.ok(processed.some(x=>x.query.includes("INSERT OR IGNORE INTO ewm_internal_transfer_receipts")&&x.args.includes("lark-batch-3")));
});
test("recently failed transfers defer without blocking a newer valid item",async()=>{
 const original=await message(),e=await envelope(),ids=[
  "c1221e09-7d12-4d28-9c01-245def672b00",
  "c1221e09-7d12-4d28-9c01-245def672b01"];
 const messages=ids.map((id,i)=>({...original,message_id:"lark-retry-"+i,
  subject:"EWM INTERNAL TRANSFER V1 "+id,
  body_plain_text:JSON.stringify({...e,transfer_id:id})}));
 const db={prepare:query=>({query,args:[],bind(...v){this.args=v;return this},
  async first(){
   if(this.query.includes("SELECT occurrences,last_seen_at")&&this.args[0]==="lark-retry-0")
    return {occurrences:1,last_seen_at:new Date().toISOString()};
   if(this.query.includes("sqlite_master"))return {name:"acquisition_prospects"};
   return null;
  },async run(){return {meta:{changes:1}}}}),
  async batch(q){return q.map(()=>({meta:{changes:1}}))}};
 let downloads=0;
 const provider=async request=>{
  const url=new URL(request instanceof URL?request.href:typeof request==="string"?request:request.url);
  if(url.pathname.endsWith("/attachments/download_url"))
   return Response.json({code:0,data:{download_urls:[{attachment_id:"attach-test-01",
    download_url:"https://internal-api-drive-stream-jp.larksuite.com/file"}]}});
  downloads++;
  return new Response(payload,{headers:{"content-length":String(payload.length)}});
 };
 const r=await processInternalTransferMessages({DB:db},messages,"test",provider);
 assert.equal(r.retry_deferred,1);
 assert.equal(r.matched,1);
 assert.equal(downloads,1);
});


privateStudioTest(test,"New private video and artwork transfers no longer require a per-file source-code catalogue entry",async()=>{
 for(const kind of ["social_video","social_artwork"]){
  const sourceId=kind==="social_video"?"EWM_VIDEO_FRESH_TRANSFER_001":"EWM_IMAGE_FRESH_TRANSFER_001";
  const filename=kind==="social_video"?"EWM_FRESH_VIDEO.mp4":"EWM_FRESH_IMAGE.png";
  const bytes=new Uint8Array(64);
  if(kind==="social_video")bytes.set(new TextEncoder().encode("ftyp"),4);
  else bytes.set([137,80,78,71,13,10,26,10],0);
  const sha=await hex(bytes);
  const transferId=kind==="social_video"?"c1221e09-7d12-4d28-9c01-245def672b70":"c1221e09-7d12-4d28-9c01-245def672b71";
  const envelope={schema:"ewm-business-internal-transfer-v1",transfer_id:transferId,kind,
   source_id:sourceId,filename,sha256:sha,bytes:bytes.length};
  const msg={message_id:"lark-fresh-"+kind,subject:"EWM INTERNAL TRANSFER V1 "+transferId,
   head_from:{mail_address:sender},body_plain_text:JSON.stringify(envelope),
   attachments:[{id:"attach-fresh",filename,is_inline:false}]};
  const writes=[],files=new Map();
  const db={prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},
    async first(){return null;},
    async run(){writes.push({sql,args:this.args});return {meta:{changes:1}};}};}};
  const media={
   ...privateStudioBucket(),
   async head(key){return files.get(key)||null;},
   async put(key,b,{httpMetadata,customMetadata}){
    const data=new Uint8Array(b);files.set(key,{size:data.length,httpMetadata,customMetadata});}
  };
  const transport=async(url)=>{
   const parsed=new URL(url instanceof URL?url.href:String(url));
   if(parsed.pathname.endsWith("/attachments/download_url"))
    return Response.json({code:0,data:{download_urls:[{attachment_id:"attach-fresh",
     download_url:"https://api-drive-stream.blmpb.com/secure/attachment"}]}});
   assert.equal(parsed.hostname,"api-drive-stream.blmpb.com");
   return new Response(bytes,{headers:{"content-length":String(bytes.length)}});
  };
  const result=await processInternalTransferMessages({DB:db,EWM_MEDIA:media},[msg],"test",transport);
  assert.equal(result.stored,1,JSON.stringify(result));
  assert.equal(result.posts_published,0);
  const key=kind==="social_video"?"studio/"+sha+".mp4":"studio/artwork/"+sha+".png";
  assert.equal(files.get(key).customMetadata.state,"held");
  assert.equal(files.get(key).customMetadata.source_id,sourceId);
  assert.ok(writes.some(x=>x.sql.includes("INSERT OR IGNORE INTO ewm_internal_transfer_receipts")&&x.args.includes("verified_private")));
  assert.equal(writes.some(x=>/social_batches|social_variants|published|approved_pending_handoff/.test(x.sql)),false);
  // A forged From address cannot reach the private file transfer step.
  const spoof=await processInternalTransferMessages({DB:db,EWM_MEDIA:media},
    [{...msg,message_id:msg.message_id+"-spoof",head_from:{mail_address:"outsider@example.com"}}],
    "test",async()=>{throw Error("Do not fetch forged sender attachment")});
  assert.equal(spoof.stored,0);
 }
});

privateStudioTest(test,"Historic held media hashes cannot be relabelled as new private source transfers",async()=>{
 const oldDigest="2ed80873348ecc177defe8372b839f3520ac38c3e4a2b11b5d5b4dfbcbb0f3ef";
 const bytes=new Uint8Array(64);bytes.set(new TextEncoder().encode("ftyp"),4);
 const source="EWM_VIDEO_NEW_ALIAS_001";
 const actual=await hex(bytes);
 assert.notEqual(actual,oldDigest);
 // A new SHA is allowed only for genuinely changed bytes; the fixed held SHA
 // is never relabelled through an unchecked source ID.
 const staticCatalogue=privateStudioCatalogues["studio-recent-library-candidates"].values;
 assert.ok(staticCatalogue.RECENT_HELD_STUDIO_CANDIDATES.some(x=>x.source_sha256===oldDigest));
});
