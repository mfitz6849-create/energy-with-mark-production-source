import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {validateHistoricalSourcePackage,reconcileHeldHistoricalResearch} from "../../workers/energy-with-mark-follow-up/src/historical-research-intake.js";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const id="file_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const name="EWM_Fictional_Club_Research_Fixture.md";
const path="/Energy With Mark Research/"+name;
const manifest={schema:"ewm-knowledge-hub-source-inventory-v1",complete:true,source_count:1,
 sources:[{source_id:id,file_name:name,library_path:path,category:"historical_research_notes"}]};
async function digest(s){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,"0")).join("")}
const content="# Club research\\n" + "Older source needs fresh recipient and operator verification. ".repeat(6);
async function original(){return {schema:"ewm-historical-research-source-v1",source_id:id,file_name:name,library_path:path,content,content_sha256:await digest(content),review_note:"Older NSW club evidence; no customer contact."}}
function db(){
 const raw=new DatabaseSync(":memory:");
 raw.exec(`CREATE TABLE ewm_internal_transfer_receipts(transfer_id TEXT PRIMARY KEY, kind TEXT, state TEXT,reason TEXT,held_payload TEXT,received_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE ewm_native_agent_jobs(id TEXT PRIMARY KEY,agent TEXT,title TEXT,detail TEXT,status TEXT,priority INTEGER,action_href TEXT,kind TEXT,idempotency_key TEXT UNIQUE,source_url TEXT,evidence_json TEXT)`);
 return {raw,DB:{prepare(sql){const q=raw.prepare(sql);let args=[];return {bind(...a){args=a;return this},async first(){return q.get(...args)||null},async all(){return {success:true,results:q.all(...args)}},async run(){const r=q.run(...args);return {meta:{changes:r.changes}}}}}}};
}
function media(){
 const files=new Map([["owner/knowledge-hub/archive/research-source-inventory-2026-11-13.json",{text:async()=>JSON.stringify(manifest)}]]);
 return {files,async get(k){return files.get(k)||null},async put(k,bytes,opt){files.set(k,{size:bytes.length,customMetadata:opt.customMetadata})},async head(k){return files.get(k)||null}};
}
test("source text is hashed and bound to exact original file id/path",async()=>{
 const input=await original();
 const result=await validateHistoricalSourcePackage(input,manifest);
 assert.equal(result.ok,true);
 assert.equal(result.category,"historical_research_notes");
 assert.equal((await validateHistoricalSourcePackage({...input,file_name:"other.md"},manifest)).reason,"source_not_in_original_inventory");
 assert.equal((await validateHistoricalSourcePackage({...input,content_sha256:"f".repeat(64)},manifest)).reason,"content_digest_mismatch");
 assert.equal((await validateHistoricalSourcePackage({...input,content:"x".repeat(120001),content_sha256:input.content_sha256},manifest)).reason,"source_size_out_of_bounds");
});
test("original contents are stored privately once, with one specialist job only",async()=>{
 const {raw,DB}=db(),R2=media(),item=await original();
 for(const [i,transfer_id] of ["transfer-one","transfer-two"].entries()){
  raw.prepare("INSERT INTO ewm_internal_transfer_receipts(transfer_id,kind,state,reason,held_payload,received_at) VALUES (?, 'historical_research','held','requires_normal_workflow_validation',?,?)").run(transfer_id,JSON.stringify(item),"2026-11-13 09:0"+i+":00");
 }
 const r=await reconcileHeldHistoricalResearch({DB,EWM_MEDIA:R2});
 assert.equal(r.processed,2);assert.equal(r.staged,1);assert.equal(r.existing,1);assert.equal(r.verified_contact_ready,0);
 assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM ewm_native_agent_jobs").get().n,1);
 const job=raw.prepare("SELECT * FROM ewm_native_agent_jobs").get();
 assert.equal(job.status,"delegated");
 assert.equal(job.kind,"historical_research_review");
 const evidence=JSON.parse(job.evidence_json);
 assert.equal(evidence.source_category,"historical_research_notes");
 assert.equal(evidence.current_facts_verified,false);
 assert.equal(evidence.customer_contact_authorized,false);
 assert.equal(evidence.content_sha256,item.content_sha256);
 assert.equal(R2.files.get(evidence.snapshot_key).customMetadata.status,"staged_not_current_evidence");
 assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM ewm_internal_transfer_receipts WHERE reason='requires_normal_workflow_validation'").get().n,0);
 assert.equal((await reconcileHeldHistoricalResearch({DB,EWM_MEDIA:R2})).staged,0);
 raw.close();
});
test("tampered source is held and creates no verified prospect or job",async()=>{
 const {raw,DB}=db(),R2=media(),item={...await original(),content_sha256:"a".repeat(64)};
 raw.prepare("INSERT INTO ewm_internal_transfer_receipts(transfer_id,kind,state,reason,held_payload) VALUES ('altered','historical_research','held','requires_normal_workflow_validation',?)").run(JSON.stringify(item));
 const r=await reconcileHeldHistoricalResearch({DB,EWM_MEDIA:R2});
 assert.equal(r.held,1);assert.equal(r.staged,0);
 assert.equal(raw.prepare("SELECT reason FROM ewm_internal_transfer_receipts").get().reason,"content_digest_mismatch");
 assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM ewm_native_agent_jobs").get().n,0);
 raw.close();
});
test("existing Worker calls guarded recovery only after mail staging, and never sends from a source",()=>{
 const index=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/index.js",import.meta.url),"utf8");
 const transfer=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/internal-transfer.js",import.meta.url),"utf8");
 const handler=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/historical-research-intake.js",import.meta.url),"utf8");
 assert.match(transfer,/historical_research:\{extensions:\["json"\],max:180000,storage:"d1"\}/);
 assert.ok(index.indexOf("processInternalTransferMessages(env,messages,token)")<index.indexOf("reconcileHeldHistoricalResearch(env)"));
 assert.match(handler,/kind='historical_research_review'/);
 assert.doesNotMatch(handler,/marketing_consent=1|ready_to_send|acquisition_outreach_deliveries|sendEmail\(|\.send\(/);
});
