import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("full owner research list uses a protected, bounded and read-only GET branch",()=>{
 const api=read("../../functions/api/crm/acquisition-workspace.ts");
 assert.match(api,/authorized\(request,env\)/);
 assert.match(api,/searchParams\.get\("view"\)==="research_queue"/);
 assert.match(api,/research_queue/);
 assert.match(api,/LIMIT 51/);
 assert.match(api,/slice\(0,50\)/);
 assert.match(api,/SELECT COUNT\(\*\) AS total/);
 assert.match(api,/p\.id>\?/);
 assert.match(api,/ORDER BY p\.id ASC/);
 assert.match(api,/\.bind\(search,search,after\)/);
 assert.match(api,/\.bind\(search,search\)/);
 assert.match(api,/Object\.prototype\.hasOwnProperty\.call\(stages,stage\)/);
 assert.match(api,/search\.length>80/);
 assert.match(api,/legal_send_clearance_verified:false,automatic_send:false/);
});
test("stage choices separate research, contact evidence, recorded basis and holds",()=>{
 const api=read("../../functions/api/crm/acquisition-workspace.ts");
 const ui=read("../../crm/acquisition/advanced/index.html");
 for(const stage of ["all","research","contact_review","basis_recorded","held"]){
  assert.ok(api.includes(stage+":"),stage);
  assert.ok(ui.includes('value="'+stage+'"'),stage);
 }
 assert.match(ui,/id="acq-queue-search"/);
 assert.match(ui,/id="acq-queue-next"/);
 assert.match(ui,/id="acq-queue-previous"/);
 assert.match(ui,/id="national-staged-start"/);
 assert.match(ui,/id="growth-legal-form"/);
 assert.match(ui,/id="growth-contact-research-form"/);
});
test("UI uses next/previous cursor, preserves original review and cannot send messages",()=>{
 const client=read("../../crm/acquisition/full-review-queue.mjs");
 const guide=read("../../crm/acquisition/owner-growth-guide.mjs");
 assert.match(client,/searchParams\.set\("view","research_queue"\)/);
 assert.match(client,/cursors\[position\+1\]/);
 assert.match(client,/position\+\+/);
 assert.match(client,/position--/);
 assert.match(client,/token=0/);
 assert.match(client,/run===token/);
 assert.match(client,/credentials:"same-origin"/);
 assert.doesNotMatch(client,/dispatchEvent\(new CustomEvent\("ewm:acquisition-queue-select"/);
 assert.match(guide,/addEventListener\("ewm:acquisition-queue-select"/);
 assert.match(guide,/buildGrowthGuide\(\{prospects:\[p\]/);
 assert.match(guide,/acq-queue-record-/);
 assert.doesNotMatch(client,/method\s*:\s*["'](?:POST|PATCH|PUT|DELETE)["']/);
});
test("filters never silently imply legal send clearance or Library import",()=>{
 const page=read("../../crm/acquisition/advanced/index.html");
 const client=read("../../crm/acquisition/full-review-queue.mjs");
 const api=read("../../functions/api/crm/acquisition-workspace.ts");
 assert.match(page,/Research and contact evidence are not permission to send/);
 assert.match(page,/Find a business you added or the AI researched/);
 assert.match(client,/No saved CRM organisations match this view/);
 assert.match(client,/permission not established/);
 assert.match(client,/not independently send-cleared/);
 assert.match(api,/Unimported Library data|not unimported Library data/);
});
