import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const html=read("crm/today/index.html");
const view=read("crm/today/calendar-handoffs.mjs");
const route=read("functions/api/crm/production-calendar.ts");
test("Monthly content calendar stays in Content, not the owner daily timetable",()=>{
 assert.doesNotMatch(html,/id="monthly-calendar"|calendar-handoffs\.mjs\?v=/);
 assert.match(html,/href="\/crm\/content-plan\//);
 const content=read("crm/content-plan/index.html");
 assert.match(content,/id="content-plan-summary"/);
 assert.match(content,/id="content-plan-next"/);
 assert.match(content,/id="content-plan-placements"/);
});
test("One in-CRM next-content job; no second website or owner paste task",()=>{
 assert.match(view,/\/api\/crm\/production-calendar/);
 assert.match(view,/\/crm\/content-plan\//);
 assert.match(view,/Existing hourly production agents/);
 assert.doesNotMatch(view,/chatgpt\.site|Download text file|I pasted this/);
 assert.doesNotMatch(view,/\.publish\(|createScheduledPost/);
});
test("Private API is origin protected; preparation never becomes a provider receipt",()=>{
 assert.match(route,/requireOwner\(request,env\)/);
 assert.match(route,/isOwnerApplicationHost/);
 assert.match(route,/request\.headers\.get\("origin"\)/);
 assert.match(route,/env\.EWM_MEDIA\.put/);
 assert.match(route,/record_week_preparation/);
 assert.match(route,/Provider receipts still belong to the existing approved Social workflow/);
 assert.doesNotMatch(route,/INSERT INTO social_batches|UPDATE social_batches|\.publish\(/);
});
