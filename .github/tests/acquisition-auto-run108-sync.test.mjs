import {readPrivateResearch,privateDataTest} from "./private-research-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const data=JSON.parse(readPrivateResearch("functions/data/national-run108-reviewed.json")||"null");
const client=read("../../crm/acquisition/national-staged-import.mjs");
const api=read("../../functions/api/crm/acquisition-workspace.ts");
const sync=read("../../functions/api/crm/national-research-sync.ts");

privateDataTest(test,"619 source rows are distinct research-only records, never imported contact authority",()=>{
 assert.equal(data.schema,"ewm-national-research-staged-v1");
 assert.equal(data.run,108);
 assert.equal(data.rows.length,619);
 const ids=data.rows.map(x=>/^Research ID ((?:NAT-\d{5}|VIC-MFG-\d{3})) — /.exec(x.verified_facts)?.[1]);
 assert.equal(new Set(ids).size,619);
 for(const row of data.rows){
  assert.equal(row.source_type,"public_business_source");
  assert.equal(row.contact_basis,"none");
  assert.equal(row.contact_email,undefined);
  assert.equal(row.contact_name,undefined);
  assert.ok(row.source_url.startsWith("https://"));
  assert.ok(/^\d{4}-\d\d-\d\d$/.test(row.source_checked_at));
 }
});

test("Run108 readback scales beyond 5000 total national research records",()=>{
 assert.match(sync,/originalIds=staged\.rows\.map/);
 assert.match(sync,/new Set\(originalIds\)\.size!==staged\.rows\.length/);
 assert.match(sync,/i\+=90/);
 assert.match(sync,/idempotency_key IN \(/);
 assert.match(sync,/\.bind\(\.\.\.keys\)/);
 assert.doesNotMatch(sync,/LIMIT 5001|records\.length>5000/);
 assert.match(sync,/all_staged_records_present:present===staged\.rows\.length/);
});

test("automatic import uses only approved offset batch path and retains all safeguards",()=>{
 assert.match(client,/AUTOKEY="ewm-run108-research-only-sync-attempt-v1"/);
 assert.match(client,/void begin\(\{automatic:true,baseline\}\)/);
 assert.match(client,/inProgress=true;stopRequested=false;start\.disabled=true;stop\.disabled=false;\s+remember\("running"\)/);
 assert.ok(client.indexOf('remember("running")')<client.indexOf("baseline=baseline||await refresh()"));
 assert.match(client,/\["running","attempted","paused","failed"\]\.includes\(sessionStorage\.getItem\(AUTOKEY\)\)/);
 assert.match(client,/remember\("paused"\)/);
 assert.match(client,/remember\("failed"\)/);
 assert.match(client,/if\(!stopRequested&&completed\)remember\("attempted"\)/);
 assert.match(client,/result\.contacts_emailed!==0\|\|result\.campaigns_activated!==0/);
 assert.match(client,/result\.imported\+result\.duplicates\+result\.skipped_invalid!==result\.received/);
 assert.match(api,/if\(input\.action==="import_prepared_national_run108_batch"\)/);
 assert.match(api,/Object\.keys\(input\)\.some\(k=>!\["action","offset"\]\.includes\(k\)\)/);
 assert.match(api,/row\.contact_basis!=="none"/);
 assert.match(api,/imported_status:"research_only"/);
 assert.match(api,/contacts_emailed:0,campaigns_activated:0/);
});

async function simulate(initial,failAt=null,pauseAt=null){
 const names=["national-staged-import","national-staged-start","national-staged-stop","national-staged-status","national-staged-summary","national-staged-progress"];
 const nodes=Object.fromEntries(names.map(k=>[k,{disabled:false,textContent:"",value:0,listeners:{},addEventListener(event,fn){this.listeners[event]=fn;}}]));
 const storage=new Map(),requests=[];
 let current=initial,confirmCalls=0;
 async function fakeFetch(path,init={}){
  let payload,status=200;
  if(init.method==="POST"){
   const request=JSON.parse(init.body);requests.push(request);
   if(request.offset===failAt){status=503;payload={error:"Synthetic database error"};}
   else{
    const received=Math.min(25,619-request.offset);
    current=Math.min(619,current+received);
    if(request.offset===pauseAt)nodes["national-staged-stop"].listeners.click?.();
    payload={ok:true,staged_run:108,staged_offset:request.offset,staged_total:619,
     imported_status:"research_only",contacts_emailed:0,campaigns_activated:0,
     received,imported:received,duplicates:0,skipped_invalid:0};
   }
  }else payload={ok:true,staged_run:108,staged_total:619,exact_id_and_name_verified:current,
   remaining:619-current,identity_conflicts:0,research_only:current,
   contact_evidence_recorded:0,owner_reviewed_basis_recorded:0,other_basis_recorded:0,
   suppressed:0,all_staged_records_present:current===619};
  return {ok:status===200,status,redirected:false,
   headers:{get:()=>"application/json"},json:async()=>payload};
 }
 new Function("document","fetch","sessionStorage","window","CustomEvent",client)(
  {getElementById:k=>nodes[k],dispatchEvent:()=>{}},fakeFetch,
  {getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  {confirm:()=>{confirmCalls++;return true;}},
  class CustomEvent{constructor(type){this.type=type;}}
 );
 for(let i=0;i<1200;i++)await Promise.resolve();
 return {current,requests,confirmCalls,status:nodes["national-staged-status"].textContent,
  session:storage.get("ewm-run108-research-only-sync-attempt-v1")};
}

test("signed-in page automatically completes 25 safely bounded batches when all rows are missing",async()=>{
 const s=await simulate(0);
 assert.equal(s.current,619);
 assert.equal(s.requests.length,25);
 assert.deepEqual(s.requests.map(x=>x.offset),Array.from({length:25},(_,i)=>i*25));
 assert.ok(s.requests.every(x=>x.action==="import_prepared_national_run108_batch"&&Object.keys(x).length===2));
 assert.equal(s.confirmCalls,0);
 assert.equal(s.session,"attempted");
 assert.match(s.status,/all 619 exact reviewed source IDs are present/);
});
test("fully synced CRM starts zero write requests",async()=>{
 const s=await simulate(619);
 assert.equal(s.requests.length,0);
 assert.equal(s.confirmCalls,0);
 assert.match(s.status,/No import needed/);
});
test("owner can pause automatic research-only sync after the current 25-record batch",async()=>{
 const s=await simulate(0,null,0);
 assert.deepEqual(s.requests.map(x=>x.offset),[0]);
 assert.equal(s.current,25);
 assert.equal(s.session,"paused");
 assert.match(s.status,/Import stopped after 25 rows/);
});
test("database error stops safely, does not declare success, and can resume later",async()=>{
 const s=await simulate(0,50);
 assert.deepEqual(s.requests.map(x=>x.offset),[0,25,50]);
 assert.equal(s.current,50);
 assert.equal(s.session,"failed");
 assert.match(s.status,/Stopped safely/);
 assert.doesNotMatch(s.status,/all 619 exact reviewed source IDs are present/);
});
test("owner-facing page describes the auto research-only process and manual pause",()=>{
 const html=read("../../crm/acquisition/advanced/index.html");
 assert.match(html,/National research — automatic safe sync/);
 assert.match(html,/Check again \/ Resume research sync/);
 assert.match(html,/Pause after this batch/);
 assert.match(html,/No contact/);
 assert.match(html,/id="national-staged-start"/);
 assert.match(html,/id="acq-why-inbox"/);
});
