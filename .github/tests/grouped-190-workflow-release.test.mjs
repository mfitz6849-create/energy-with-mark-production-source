import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import { APPROVED_WORKFLOWS, WORKFLOW_AUDIT_VERSION } from "../../functions/approved-190-workflow-register.mjs";
import { ownerJsonWriteGuard } from "../../functions/api/crm/owner-json-write-guard.mjs";
test("every approved v2.33 workflow appears exactly once and without fabricated operational status",()=>{
 assert.equal(WORKFLOW_AUDIT_VERSION,"2.33");
 assert.equal(APPROVED_WORKFLOWS.length,190);
 assert.equal(new Set(APPROVED_WORKFLOWS.map(x=>x.id)).size,190);
 assert.deepEqual(Array.from({length:12},(_,i)=>APPROVED_WORKFLOWS.filter(w=>w.section===i+1).length),[7,12,14,15,16,15,15,18,18,20,20,20]);
 for(const w of APPROVED_WORKFLOWS){assert.equal(Number(w.id.split(".")[0]),w.section);assert.ok(w.title.length>8&&w.requirement.length>50,w.id);assert.ok(w.entry.startsWith("/"),w.id);}
 const api=readFileSync(new URL("../../functions/api/crm/workflow-register.ts",import.meta.url),"utf8");
 const release=readFileSync(new URL("../../crm/release/evidence-view.mjs",import.meta.url),"utf8");
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/ready:"unverified",in_use:"unverified",operational:"unverified"/);
 assert.doesNotMatch(api,/env\.DB|\.run\(/);
 assert.match(release,/\/api\/crm\/workflow-register/);
 assert.match(release,/observations\.slice\(0,4\)/);
});
test("manual Lark Inbox/Sent sync requires owner same-origin JSON, fails closed and counts messages not SQL actions",()=>{
 const sync=readFileSync(new URL("../../functions/api/crm/communications/sync.ts",import.meta.url),"utf8");
 const request=(origin,contentType)=>({url:"https://energywithmark.com.au/api/crm/communications/sync",headers:{get:n=>n==="origin"?origin:n==="content-type"?contentType:null}});
 assert.equal(ownerJsonWriteGuard(request("https://energywithmark.com.au","application/json")).ok,true);
 assert.equal(ownerJsonWriteGuard(request("https://attacker.invalid","application/json")).ok,false);
 assert.equal(ownerJsonWriteGuard(request(null,"application/json")).ok,false);
 assert.equal(ownerJsonWriteGuard(request("https://energywithmark.com.au","application/x-www-form-urlencoded")).ok,false);
 assert.match(sync,/ownerJsonWriteGuard\(request\)/);
 assert.match(sync,/JSON\.parse\(raw\)/);
 assert.match(sync,/new TextEncoder\(\)\.encode\(raw\)\.byteLength > 1200/);
 assert.match(sync,/SELECT name FROM sqlite_master WHERE type='table'/);
 assert.doesNotMatch(sync,/CREATE TABLE IF NOT EXISTS/);
 assert.match(sync,/syncedMessageCount \+= 1/);
 assert.match(sync,/synced_count: syncedMessageCount/);
 assert.doesNotMatch(sync,/synced_count: statements\.length/);
});
