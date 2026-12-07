import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluateSocialWorkOrderFreshness} from "../../functions/social-content-policy.mjs";
const now=new Date("2026-10-30T04:00:00Z");
const current={schema:"ewm-social-batch-v1",items:[{item_id:"post-1",platform:"facebook",publish_at:"2026-11-02T00:00:00Z",research:[{checked_at:"2026-10-29",recheck_by:"2026-11-03"}]}]};
test("approval and work-order readiness hold expired slots or stale research",()=>{
 assert.equal(evaluateSocialWorkOrderFreshness(current,now).ready,true);
 assert.equal(evaluateSocialWorkOrderFreshness({...current,items:[{...current.items[0],publish_at:"2026-10-29T00:00:00Z"}]},now).ready,false);
 assert.equal(evaluateSocialWorkOrderFreshness({...current,items:[{...current.items[0],research:[{checked_at:"2026-10-29",recheck_by:"2026-10-30"}]}]},now).ready,false);
 assert.equal(evaluateSocialWorkOrderFreshness({...current,items:[{...current.items[0],research:[]}]},now).ready,false);
});
test("Australian research checked on Melbourne 11 November is current before UTC reaches 11 November",()=>{
 const duringMorning=new Date("2026-11-10T22:45:00Z"); // 11 Nov, 09:45 Melbourne
 const manifest={schema:"ewm-social-batch-v1",items:["facebook","instagram"].map(platform=>({
  item_id:"workshop-"+platform,platform,
  publish_at:"2026-11-19T22:30:00Z",
  research:[{checked_at:"2026-11-11",recheck_by:"2026-12-11"}]
 }))};
 assert.deepEqual(evaluateSocialWorkOrderFreshness(manifest,duringMorning),{ready:true,reasons:[]});
 const tomorrow={...manifest,items:manifest.items.map(item=>({
  ...item,research:[{checked_at:"2026-11-12",recheck_by:"2026-12-11"}]
 }))};
 assert.equal(evaluateSocialWorkOrderFreshness(tomorrow,duringMorning).ready,false,
  "truly future claim verification remains blocked");
 const expired={...manifest,items:manifest.items.map(item=>({
  ...item,research:[{checked_at:"2026-11-11",recheck_by:"2026-11-11"}]
 }))};
 assert.equal(evaluateSocialWorkOrderFreshness(expired,duringMorning).ready,false,
  "research due for recheck today remains blocked");
 assert.equal(evaluateSocialWorkOrderFreshness({
  ...manifest,items:manifest.items.map(item=>({...item,publish_at:"2026-11-10T22:30:00Z"}))
 },duringMorning).ready,false,"expired posting times remain blocked");
});
test("Melbourne date boundaries follow daylight saving, not the server timezone",()=>{
 const beforeMidnight=new Date("2026-11-10T12:59:00Z"); // 10 Nov 23:59 AEDT
 const afterMidnight=new Date("2026-11-10T13:01:00Z"); // 11 Nov 00:01 AEDT
 const m={items:[{item_id:"post",platform:"facebook",
  publish_at:"2026-11-20T04:00:00Z",
  research:[{checked_at:"2026-11-11",recheck_by:"2026-12-11"}]}]};
 assert.equal(evaluateSocialWorkOrderFreshness(m,beforeMidnight).ready,false);
 assert.equal(evaluateSocialWorkOrderFreshness(m,afterMidnight).ready,true);
});
test("owner approval and work-order retrieval require fresh independent media checks",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/social-workspace.ts",import.meta.url),"utf8");
 const js=readFileSync(new URL("../../crm/social/social.js",import.meta.url),"utf8");
 assert.match(api,/const freshness = evaluateSocialWorkOrderFreshness\(verified\.manifest\)/);
 assert.match(api,/const freshness = evaluateSocialWorkOrderFreshness\(result\.manifest\)/);
 assert.match(api,/const freshness = evaluateSocialWorkOrderFreshness\(manifest\)/);
 assert.match(api,/execution_readiness: freshness\.ready/);
 assert.match(api,/const checked = await verifyManifestForOwnerReview\(env,batch\.manifest_json, batch\.manifest_sha256\)/);
 assert.match(js,/execution_readiness!=="reviewed_current_media"/);
});
test("old content page is read-only and active Social workspace is unique",()=>{
 const html=readFileSync(new URL("../../crm/content/index.html",import.meta.url),"utf8");
 const legacy=readFileSync(new URL("../../functions/api/crm/content-calendar.ts",import.meta.url),"utf8");
 assert.match(html,/read-only/);
 assert.match(html,/href="\/crm\/social\/"/);
 assert.match(legacy,/This earlier content calendar is read-only/);
 assert.doesNotMatch(html,/content-batch-form/);
});
