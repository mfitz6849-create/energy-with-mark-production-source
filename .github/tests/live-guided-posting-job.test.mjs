import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {collectOwnerWork} from "../../crm/today/whole-day-policy.mjs";
import {normalizeWorkReceiptFile,providerForUrl} from "../../functions/social-work-receipt-normalize.mjs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Live Today shows verified Metricool-first and direct Work items as one posting job",()=>{
 const base={ordered_plan:{items:[]}},agents={queue:[],source_state:{},source_failures:[]};
 const direct={generated_at:"2026-11-08T12:00:00.000Z",work_ready:false,
   ready:[],metricool_first:[{action_key:"a".repeat(64),platform:"facebook"}]};
 const jobs=collectOwnerWork(base,agents,{items:[]},"2026-11-09",null,direct,null);
 const next=jobs.owner.find(x=>x.id.startsWith("social:direct-work-publishing:"));
 assert.ok(next);assert.equal(next.href,"/crm/publish/");
 assert.match(next.title,/Publish the next approved/);
 assert.equal(next.batch_count,undefined);
 const today=read("crm/today/whole-day-view.mjs");
 assert.match(today,/isApprovedPostingJob\(job\)\?"\/crm\/publish\//);
 assert.match(today,/Open posting job/);
});
test("The guided page only loads real exact approvals and SHA-verified Work originals",()=>{
 const ui=read("crm/publish/publish.mjs"),page=read("crm/publish/index.html");
 assert.match(page,/ONE JOB.*ONE SCREEN.*ONE NEXT ACTION/);
 assert.match(ui,/\/api\/crm\/social-direct-handoff/);
 assert.match(ui,/\/api\/crm\/social-work-receipts/);
 assert.match(ui,/buildPublicationWorkZip/);
 assert.match(ui,/social-manual-report/);
 assert.match(ui,/exact approved caption/i);
 assert.match(ui,/metricool/);assert.match(ui,/buffer/);assert.match(ui,/socialchamp/);
 assert.match(ui,/native/);assert.match(ui,/manual/);
 assert.doesNotMatch(ui,/chatgpt\.site/);
 assert.doesNotMatch(ui,/\.publish\(|createScheduledPost\(/);
});
test("Manual report requires current owner approval and saves unverified evidence only",()=>{
 const route=read("functions/api/crm/social-manual-report.ts");
 const handoff=read("functions/api/crm/social-direct-handoff.ts");
 const receipts=read("functions/api/crm/social-work-receipts.ts");
 assert.match(route,/isOwnerApplicationHost/);
 assert.match(route,/requireOwner\(request,env\)/);
 assert.match(route,/request\.headers\.get\("origin"\)/);
 assert.match(route,/social_batches WHERE id=\?/);
 assert.match(route,/await sha256\(saved\.manifest_json\)/);
 assert.match(route,/item\.action_key!==action/);
 assert.match(route,/owner_reported_unverified/);
 assert.match(route,/provider_verified:false/);
 assert.match(route,/social_provider_receipts WHERE batch_id=\? AND item_id=\?/);
 assert.match(handoff,/social\/manual-owner-reports\/v1\//);
 assert.match(receipts,/manual_reported_count/);
 assert.doesNotMatch(route,/INSERT INTO social_provider_receipts|UPDATE social_batches|\.publish\(/);
});
test("Metricool receipts are validated by exact trusted URL and cannot fabricate an ID",()=>{
 assert.equal(providerForUrl("https://app.metricool.com/planner"),"metricool");
 assert.equal(providerForUrl("https://metricool.com.evil.example/planner"),null);
 const receipt={schema:"ewm-social-work-receipts-v1",receipts:[{
  batch_id:"11111111-1111-4111-8111-111111111111",item_id:"22222222-2222-4222-8222-222222222222",
  item_sha256:"a".repeat(64),action_key:"b".repeat(64),platform:"instagram",
  provider:"metricool",provider_url:"https://app.metricool.com/planner",
  outcome:"scheduled",scheduled_at:"2026-11-18T09:30:00+11:00",checked_at:"2026-11-08T12:00:00Z"
 }]};
 assert.equal(normalizeWorkReceiptFile(receipt).ok,true);
 receipt.receipts[0].provider_url="https://metricool.com.evil.example/schedule";
 assert.equal(normalizeWorkReceiptFile(receipt).ok,false);
});

test("A recent past-due owner-approved post stays confirmation-only, never re-eligible for a new schedule",()=>{
 const source=read("functions/api/crm/social-manual-due.ts");
 const today=read("crm/today/whole-day-view.mjs");
 const ui=read("crm/publish/publish.mjs");
 assert.match(source,/Date\.parse\(item\.publish_at\)/);
 assert.match(source,/time>now\|\|time<start/);
 assert.match(source,/manual_confirmation_only_past_due/);
 assert.match(source,/social\/manual-owner-reports\/v1\//);
 assert.match(source,/social\/work-schedule-receipts\/v1\//);
 assert.match(source,/social_provider_receipts WHERE batch_id=\?/);
 assert.match(today,/read\("\/api\/crm\/social-manual-due"\)/);
 assert.match(ui,/reportOnly\?"manual"/);
 assert.match(ui,/select\.disabled=true/);
 assert.match(ui,/Do not schedule or publish a new post/i);
 const direct={generated_at:"2026-11-08T11:00:00Z",ready:[],metricool_first:[]};
 const overdue={pending:[{item_id:"manual-original"}]};
 const jobs=collectOwnerWork({ordered_plan:{items:[]}},{queue:[],source_state:{},source_failures:[]},
  {items:[]},"2026-11-09",null,direct,null,overdue);
 assert.ok(jobs.owner.some(x=>x.title==="Confirm a completed manual social post"&&x.href==="/crm/publish/"));
});
