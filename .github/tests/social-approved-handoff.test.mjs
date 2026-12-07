import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedMetricoolHandoff} from "../../crm/social/approved-scheduling-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const good={
 status:"approved_pending_handoff",execution_readiness:"reviewed_current_media",
 manifest_sha256:"a".repeat(64),media_reverified_at:"2026-10-30T10:00:00.000Z",
 work_order:{batch_id:"batch1",items:[{item_id:"item1",platform:"facebook",account_id:"facebook-123",
  asset_url:"https://energywithmark.com.au/assets/social/finished-video.mp4",
  publish_at:"2026-11-02T00:00:00Z",action_key:"b".repeat(64),body:"Approved content"}]}
};
test("only exact rechecked owner approved batch may be prepared for provider scheduling",()=>{
 const t=approvedMetricoolHandoff(good);
 assert.match(t,/NOT a schedule confirmation/);
 assert.match(t,/Metricool/);
 assert.match(t,/action_key/);
 assert.match(t,/Prevent duplicate scheduling/);
 assert.match(t,/Do not add platforms/);
 assert.throws(()=>approvedMetricoolHandoff({...good,status:"pending_owner_approval"}));
 assert.throws(()=>approvedMetricoolHandoff({...good,execution_readiness:"held_expired_or_stale"}));
 assert.throws(()=>approvedMetricoolHandoff({...good,manifest_sha256:"invalid"}));
 assert.throws(()=>approvedMetricoolHandoff({...good,work_order:{...good.work_order,items:[]}}));
 assert.throws(()=>approvedMetricoolHandoff({...good,work_order:{...good.work_order,items:[{...good.work_order.items[0],action_key:""}]}}));
});
test("copy handoff does not call Metricool or change owner approval, only reads existing CRM",()=>{
 const ui=read("../../crm/social/approved-scheduling.mjs");
 const html=read("../../crm/social/index.html");
 const core=read("../../crm/social/social.js");
 assert.match(ui,/fetch\("\/api\/crm\/social-workspace"/);
 assert.doesNotMatch(ui,/method:\s*"POST"|\bcreateScheduledPost\b|\bsendScheduledPostForReview\b/);
 assert.match(read("../../crm/social/approved-scheduling-policy.mjs"),/execution_readiness/);
 assert.match(ui,/approvedMetricoolHandoff\(order\)/);
 assert.match(html,/studio-copy-approved/);
 assert.match(html,/studio-copy-all-approved/);
 assert.match(ui,/ready\.join/);
 assert.match(ui,/held\.push\(id\)/);
 assert.match(html,/studio-approved-batch/);
 assert.match(core,/dispatchEvent\(new Event\('ewm-social-updated'\)\)/);
 assert.match(core,/approve_batch/);
});
