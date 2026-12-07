import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {collectOwnerWork,planDay} from "../../crm/today/whole-day-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const html=read("../../crm/today/index.html"),ui=read("../../crm/today/whole-day-view.mjs");
const mail=read("../../crm/today/work-controls.mjs"),css=read("../../crm/owner-simple.css");

test("Today uses one next action, a full daily timetable, and collapsed secondary details",()=>{
 assert.match(html,/id="next-job"/);
 assert.match(html,/id="next-details"/);
 assert.match(html,/id="day-plan"/);
 assert.match(html,/id="upcoming"/);
 assert.match(html,/id="coverage"/);
 assert.ok(html.indexOf('id="next-job"')<html.indexOf('id="day-plan"'));
 assert.equal((html.match(/id="day-plan"/g)||[]).length,1);
 assert.doesNotMatch(html,/id="monthly-calendar"|id="native-agent-brief"/);
 const planner=read("../../crm/today/daily-planner.mjs");
 assert.match(planner,/jobs\.owner\.sort/);
 assert.match(planner,/read\("\/api\/crm\/owner-planner"\)/);
 assert.match(css,/--ewm-touch:46px/);
});
test("decision list shows next 3 jobs, then collapsed remainder; mail is not duplicated",()=>{
 assert.match(ui,/items\.slice\(0,3\)/);
 assert.match(ui,/Your next action/);
 assert.match(ui,/See "\+rest\.length\+" more saved action/);
 assert.match(ui,/jobs\.owner\.filter\(x=>x\.source!=="mail"\)/);
 assert.match(ui,/renderMailDecisions\(c,b,load\)/);
 assert.match(ui,/mailState\?\.pending/);
 assert.match(mail,/return \{pending:open,dismissed:closed,available:true\}/);
});
test("Today only flags real complete social batches or verified one-click videos; old agent notices are NOT approvals",()=>{
 assert.match(ui,/loadReadySocialApprovals\(read\)/);
 assert.match(ui,/collectOwnerWork\(a,b,c,day,socialReview,directWork,socialReady,manualDue\)/);
 const day="2026-11-08";
 const base={queue:[],source_state:{},source_failures:[]};
 const standard={verified:true,batches:[{id:"3903db70-bdc7-4fc6-a681-8abc00000002",
  title:"Bakery Energy Checks",items:[{platform:"facebook"},{platform:"instagram"}]}],held:[]};
 const none={verified:true,batches:[],held:[]};
 const video={items:[
  {owner_action_available:true,status:"needs_review",hosted:true,production_preflight_complete:true},
  {owner_action_available:false,status:"approved"},
 ]};
 const imageOnly=collectOwnerWork({ordered_plan:{items:[]}},base,{items:[]},day,null,null,standard);
 assert.equal(imageOnly.owner.filter(x=>x.source==="social").length,1);
 assert.equal(imageOnly.owner.find(x=>x.source==="social").batch_count,1);
 assert.match(imageOnly.owner.find(x=>x.source==="social").detail,/1 finished post is verified/);
 const videoOnly=collectOwnerWork({ordered_plan:{items:[]}},base,{items:[]},day,video,null,none);
 assert.equal(videoOnly.owner.filter(x=>x.source==="social").length,1);
 const both=collectOwnerWork({ordered_plan:{items:[]}},base,{items:[]},day,video,null,standard);
 assert.equal(both.owner.find(x=>x.source==="social").batch_count,2);
 const legacy={...base,queue:[{id:"legacy-video",source:"social",approval:"owner_exact_content_approval",title:"Review social"}]};
 const phantom=collectOwnerWork({ordered_plan:{items:[]}},legacy,{items:[]},day,null,null,none);
 assert.equal(phantom.owner.filter(x=>x.source==="social").length,0);
 assert.ok(phantom.delegated.some(x=>x.source==="social"));
 const heldVideo={items:[{owner_action_available:true,status:"held_for_production_checks",hosted:true,production_preflight_complete:false}]};
 const blocked=collectOwnerWork({ordered_plan:{items:[]}},legacy,{items:[]},day,heldVideo,null,none);
 assert.equal(blocked.owner.filter(x=>x.source==="social").length,0);
});
test("customer commitments and mail evidence remain accessible, not auto-completed",()=>{
 const day="2026-11-02";
 const customer={id:"c1",opportunity_id:"o1",action:"Phone the customer",name:"A",reason:"Customer action",scheduled_at:"2026-11-02T00:30:00Z",saved_action:true,saved_action_text:"Phone the customer"};
 const agents={queue:[{id:"m1",source:"mail",source_id:"message-1"}],source_state:{},source_failures:[]};
 const result=collectOwnerWork({ordered_plan:{items:[customer]}},agents,{items:[{message_id:"message-1",subject:"Quote request",from_email:"customer@example.com"}]},day,{items:[]});
 assert.equal(result.owner.filter(x=>x.source==="customers").length,1);
 assert.equal(result.owner.filter(x=>x.source==="mail").length,1);
 assert.match(ui,/attachCustomerCompletion/);
 assert.match(mail,/complete_action:true/);
 assert.match(mail,/\/api\/crm\/communications\/review-decision/);
 assert.doesNotMatch(ui,/createScheduledPost|publishPost|automatic.*send\(/);
});
test("unverified calendar never assigns actual appointment times",()=>{
 const plan=planDay({day:"2026-11-02",owner:[{id:"a",minutes:30}],events:[],calendarVerified:false});
 assert.equal(plan.verified,false);
 assert.equal(plan.scheduled.length,0);
 assert.match(ui,/Calendar times not confirmed/);
 assert.match(ui,/No unverified time is assigned/);
});
