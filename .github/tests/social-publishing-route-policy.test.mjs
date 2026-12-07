import test from "node:test";
import assert from "node:assert/strict";
import {routeApprovedPostItems,METRICOOL_FREE_MONTHLY_POSTS,PLATFORM_WINDOWS,suggestPostingWindows}
 from "../../functions/social-publishing-route-policy.mjs";
const now=new Date("2026-11-01T06:00:00Z"),sha=n=>n.toString(16).padStart(64,"0");
const post=(n,p="facebook",date)=>({
 batch_id:"batch-"+n,item_id:"item-"+n,action_key:sha(n+1),
 platform:p,account_id:"actual-connected-account",asset_url:"https://energywithmark.com.au/verified.mp4",
 publish_at:date||new Date(Date.parse("2026-11-03T01:00:00Z")+n*86400000).toISOString()
});
test("20 per calendar month, reserve two and route overflow to optional Chrome Work",()=>{
 const list=Array.from({length:21},(_,i)=>post(i,"facebook",new Date(Date.parse("2026-11-01T20:00:00Z")+i*86400000).toISOString()));
 const r=routeApprovedPostItems(list,{now,capacity:18});
 assert.equal(METRICOOL_FREE_MONTHLY_POSTS,20);
 assert.equal(r.counts.metricool_check,18);
 assert.equal(r.counts.chrome_direct_candidate,3);
 assert.equal(r.actual_metricool_usage_verified,false);
 assert.ok(r.items.every(x=>x.provider_receipt_verified===false));
 assert.ok(r.items.every(x=>x.original_time_preserved));
});
test("duplicate identity, same-platform daily collisions and past orders all held",()=>{
 const one=post(1,"facebook","2026-11-03T01:00:00Z"),other=post(2,"facebook","2026-11-03T05:00:00Z");
 const copy={...post(3,"tiktok","2026-11-04T04:00:00Z"),action_key:one.action_key};
 const past=post(4,"youtube","2026-10-30T04:00:00Z");
 const r=routeApprovedPostItems([one,other,copy,past],{now});
 assert.equal(r.counts.metricool_check,1);
 assert.equal(r.counts.held,3);
});
test("snapshots are only suggestions and cannot rewrite approved work orders",()=>{
 const values=suggestPostingWindows({platform:"youtube",now});
 assert.ok(values.length>0&&values.every(x=>x.approved===false&&x.requires_new_manifest===true));
 assert.ok(PLATFORM_WINDOWS.facebook.includes(10)&&PLATFORM_WINDOWS.youtube.includes(16));
 assert.deepEqual(suggestPostingWindows({platform:"linkedin",now}),[]);
});
