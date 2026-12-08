import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {localDay,workdayFor,collectOwnerWork,planDay,suggestDay} from "../../crm/today/whole-day-policy.mjs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Today means the real Melbourne date, even after closing and on weekends",()=>{
 assert.equal(workdayFor(new Date("2026-11-09T07:20:00Z")),"2026-11-09");
 assert.equal(workdayFor(new Date("2026-11-08T15:05:00Z")),"2026-11-09");
 assert.equal(workdayFor(new Date("2026-11-07T11:00:00Z")),"2026-11-07");
});
test("Real customer action remains; known synthetic audit record and generic unplanned sales lead stay out of Today",()=>{
 const today={ordered_plan:{items:[
  {id:"audit",opportunity_id:"s",reference:"EWM-AUDIT-TEST-001",name:"Synthetic",priority:"urgent",action:"Call",scheduled_at:"2026-11-09T00:30:00Z"},
  {id:"real",opportunity_id:"r",reference:"EWM-REAL-42",name:"Actual customer",priority:"urgent",action:"Call customer",scheduled_at:"2026-11-09T00:30:00Z"},
  {id:"unplanned",opportunity_id:"u",reference:"EWM-REAL-43",priority:"unplanned",action:"Set a next action"},
  {id:"future",opportunity_id:"f",reference:"EWM-REAL-44",priority:"scheduled",action:"Check bill",scheduled_at:"2026-11-12T00:30:00Z"}
 ]}};
 const result=collectOwnerWork(today,{queue:[],source_failures:[]},{items:[]},"2026-11-09");
 assert.deepEqual(result.owner.filter(x=>x.source==="customers").map(x=>x.id),["customer:r"]);
 assert.deepEqual(result.upcoming.map(x=>x.id),["customer:f"]);
});
test("Calendar verified scheduling preserves confirmed commitments, lunch and personal fixed slot",()=>{
 const day="2026-11-09",tasks=[
  {id:"urgent",title:"Customer call",priority:0,minutes:30},
  {id:"personal",title:"Film video",priority:2,minutes:45,preferred_time:"10:00"},
  {id:"other",title:"Other follow-up",priority:3,minutes:30}
 ];
 const events=[{start:"2026-11-09T01:30:00Z",end:"2026-11-09T02:00:00Z",category:"fixed_commitment"}];
 const p=planDay({day,owner:tasks,events,calendarVerified:true,now:new Date("2026-11-08T11:00:00Z")});
 assert.equal(p.verified,true);
 assert.equal(p.commitments.length,1);
 assert.ok(p.lunch);
 const saved=p.scheduled.find(x=>x.job.id==="personal");
 assert.equal(new Date(saved.start).toLocaleTimeString("en-GB",{timeZone:"Australia/Melbourne",hour:"2-digit",minute:"2-digit"}),"10:00");
 for(const a of p.scheduled)for(const b of p.commitments){
  assert.ok(Date.parse(a.end)<=Date.parse(b.start)||Date.parse(a.start)>=Date.parse(b.end));
 }
 for(const a of p.scheduled)assert.ok(Date.parse(a.end)<=Date.parse(p.lunch.start)||Date.parse(a.start)>=Date.parse(p.lunch.end));
});
test("If Google Calendar is offline, times are PROVISIONAL and events are never represented as confirmed",()=>{
 const args={day:"2026-11-09",owner:[{id:"followup",title:"Call",minutes:30,priority:1}],events:[],calendarVerified:false,now:new Date("2026-11-08T12:00:00Z")};
 assert.equal(planDay(args).scheduled.length,0,"Old safe API still does not claim verified slots");
 const p=suggestDay(args);
 assert.equal(p.verified,false);assert.equal(p.provisional,true);
 assert.equal(p.scheduled.length,1);assert.equal(p.commitments.length,0);
 assert.match(p.reason,/may overlap existing appointments/);
});
test("Weekend only assigns owner-chosen times; regular work is visible as unassigned",()=>{
 const p=planDay({day:"2026-11-07",owner:[
  {id:"regular",minutes:30},
  {id:"chosen",minutes:30,preferred_time:"10:00"}
 ],events:[],calendarVerified:true,now:new Date("2026-11-06T10:00:00Z")});
 assert.deepEqual(p.scheduled.map(x=>x.job.id),["chosen"]);
 assert.deepEqual(p.overflow.map(x=>x.id),["regular"]);
});
test("Live Today is a plain time ordered personal planner, not a technical or monthly content dashboard",()=>{
 const html=read("crm/today/index.html"),script=read("crm/today/daily-planner.mjs");
 assert.match(html,/id="next-job"/);assert.match(html,/id="day-plan"/);
 assert.match(html,/id="personal-form"/);assert.match(html,/id="upcoming"/);
 assert.match(html,/<script type="module" src="\/crm\/today\/daily-planner\.mjs\?v=\d{8}-[a-z0-9-]+"\s*><\/script>/);
 assert.doesNotMatch(html,/id="monthly-calendar"|id="native-agent-brief"|id="owner-decisions"/);
 assert.match(script,/read\("\/api\/crm\/owner-planner"\)/);
 assert.match(script,/read\("\/api\/crm\/native-agents\?view=today"\)/);
 assert.match(script,/suggestDay\(/);
 assert.match(script,/action:"complete"/);
 assert.match(script,/action:"postpone"/);
 assert.match(script,/action:"create"/);
 assert.match(script,/Owner sign-in is needed/);
 assert.doesNotMatch(script,/\.publish\(|createScheduledPost\(/);
});
test("Personal task API is owner-only and cannot complete CRM customer or provider actions",()=>{
 const source=read("functions/api/crm/owner-planner.ts");
 assert.match(source,/isOwnerApplicationHost/);
 assert.match(source,/requireOwner\(req,env\)/);
 assert.match(source,/request\.headers\.get\("origin"\)/);
 assert.match(source,/EWM_MEDIA\.list/);
 assert.match(source,/onlyIf=\{etagMatches:etag\}/);
 assert.match(source,/owner_reported_complete/);
 assert.doesNotMatch(source,/UPDATE opportunities|INSERT INTO social_provider_receipts|createScheduledPost/);
});
