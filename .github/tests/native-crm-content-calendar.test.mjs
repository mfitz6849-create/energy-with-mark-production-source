import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {generateCalendar,periodFor,weeksForCalendar,refreshNativeCalendar,calendarKey} from "../../functions/production-calendar-engine.mjs";
test("71 native content proposals across exactly 11 surfaces, never scheduling or granting approval",()=>{
 const month=generateCalendar("2026-11-15");
 assert.equal(month.start,"2026-11-15");assert.equal(month.end,"2026-12-14");
 assert.equal(month.next_due,"2026-12-07");
 assert.equal(month.placements.length,71);
 assert.equal(month.summary.kinds.social,35);assert.equal(month.summary.kinds.video,36);
 assert.equal(month.summary.platform_surfaces,11);
 assert.equal(new Set(month.placements.map(p=>p.id)).size,71);
 assert.ok(month.placements.every(p=>p.approval_status==="not_approved"&&
  p.provider_status==="not_scheduled_unverified"&&p.provenance.includes("not_original")));
 assert.ok(month.placements.every(p=>p.local_date>=month.start&&p.local_date<=month.end));
 assert.ok(month.placements.filter(p=>p.kind==="video").every(p=>/No voiceover/.test(p.production_brief)));
 assert.equal(month.original_separate_planner_imported,false);
});
test("Native weekly batches start 15–19 Nov, then seven day batches; first due 8 Nov",()=>{
 const weeks=weeksForCalendar(generateCalendar("2026-11-15"));
 assert.equal(weeks[0].start,"2026-11-15");assert.equal(weeks[0].end,"2026-11-19");
 assert.equal(weeks[0].due,"2026-11-08");
 assert.equal(weeks[1].start,"2026-11-20");assert.equal(weeks[1].end,"2026-11-26");
 assert.equal(weeks.reduce((n,w)=>n+w.count,0),71);
});
test("Calendar idempotency on R2 and automatic rollover seven days before end",async()=>{
 const map=new Map(),bucket={
  get:async key=>map.has(key)?{json:async()=>JSON.parse(map.get(key))}:null,
  put:async (key,value)=>{map.set(key,value)}
 };
 const env={EWM_MEDIA:bucket};
 let current=await refreshNativeCalendar(env,new Date("2026-11-08T11:00:00Z"));
 assert.equal(current.current_created,true);assert.equal(current.next_ready,false);
 assert.equal(map.has(calendarKey("2026-11-15")),true);
 current=await refreshNativeCalendar(env,new Date("2026-11-08T11:10:00Z"));
 assert.equal(current.current_created,false);assert.equal(map.size,1);
 const before=await refreshNativeCalendar(env,new Date("2026-12-06T12:00:00Z"));
 assert.equal(before.next_ready,false);
 const due=await refreshNativeCalendar(env,new Date("2026-12-07T12:00:00Z"));
 assert.equal(due.next_ready,true);assert.equal(due.next_created,true);
 assert.equal(due.next_month.start,"2026-12-15");assert.equal(map.size,2);
 const repeated=await refreshNativeCalendar(env,new Date("2026-12-07T13:00:00Z"));
 assert.equal(repeated.next_created,false);assert.equal(map.size,2);
});
test("Today no longer refers to the other system or owner task-file copying",()=>{
 const today=readFileSync(new URL("../../crm/today/calendar-handoffs.mjs",import.meta.url),"utf8");
 const html=readFileSync(new URL("../../crm/today/index.html",import.meta.url),"utf8");
 const handler=readFileSync(new URL("../../functions/api/crm/production-calendar.ts",import.meta.url),"utf8");
 assert.doesNotMatch(today,/chatgpt\.site|Copy task file|Open existing calendar/);
 assert.match(today,/\/crm\/content-plan\//);assert.match(html,/href="\/crm\/content-plan\//);
 assert.match(handler,/requireOwner\(request,env\)/);
 assert.match(handler,/request\.headers\.get\("origin"\)/);
 assert.match(handler,/record_week_preparation/);
 assert.doesNotMatch(handler,/UPDATE social_batches|INSERT INTO social_batches/);
});
