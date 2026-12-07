import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {overviewPeriods,pair,safeCount} from "../../functions/business-overview-period.mjs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Weekly periods compare matching elapsed time from Melbourne Mondays",()=>{
 const now=new Date("2026-11-08T16:15:00Z"); // Mon 9 Nov 03:15 AEDT
 const x=overviewPeriods(now,"week");
 assert.equal(x.mode,"week");
 assert.equal(x.current.start_day,"2026-11-09");
 assert.equal(x.previous.start_day,"2026-11-02");
 assert.equal(x.current.end,now.toISOString());
 assert.equal(Date.parse(x.current.end)-Date.parse(x.current.start),
  Date.parse(x.previous.end)-Date.parse(x.previous.start));
 assert.match(x.comparison,/Matching elapsed time/);
});
test("Monthly periods compare November-to-date with a matching part of October",()=>{
 const p=overviewPeriods(new Date("2026-11-08T16:15:00Z"),"month");
 assert.equal(p.current.start_day,"2026-11-01");
 assert.equal(p.previous.start_day,"2026-10-01");
 assert.ok(Date.parse(p.previous.end)<Date.parse(p.current.start));
 assert.equal(Date.parse(p.previous.end)-Date.parse(p.previous.start),
  Date.parse(p.current.end)-Date.parse(p.current.start));
});
test("A leap-year short previous month clamps rather than drifting into the current period",()=>{
 const p=overviewPeriods(new Date("2026-03-31T12:00:00Z"),"month");
 assert.equal(p.current.start_day,"2026-03-01");
 assert.equal(p.previous.start_day,"2026-02-01");
 assert.ok(Date.parse(p.previous.end)<=Date.parse(p.current.start));
});
test("Missing measurements never turn into a zero",()=>{
 assert.equal(safeCount(null),null);
 assert.equal(safeCount(undefined),null);
 assert.equal(safeCount(""),null);
 assert.equal(safeCount(0),0);
 assert.equal(safeCount("0"),0);
 assert.equal(safeCount("19"),19);
 assert.equal(safeCount(-1),null);
 assert.deepEqual(pair({a:0,b:null},"a","b"),{current:0,previous:null});
 assert.deepEqual(pair(null,"a","b"),{current:null,previous:null});
});
test("One read-only owner API provides period figures and never invents positive replies or platform engagement",()=>{
 const api=read("functions/api/crm/business-overview.ts");
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/business-overview-period\.mjs/);
 assert.match(api,/loadSocialReceiptReconciliation\(env\.DB,env\.EWM_MEDIA/);
 assert.match(api,/known=s\?\.verified===true/);
 assert.match(api,/known\?safeCount\(s\[key\]\):null/);
 const receipts=read("functions/social-receipt-reconciliation.mjs");
 assert.match(receipts,/verifiedDatabaseRow=row=>row\?\.evidence_class==="provider_readback_verified"/);
 assert.match(api,/acquisition_outreach_deliveries/);
 assert.match(api,/status='sent'/);
 assert.match(api,/positive_replies:metric\(null,null/);
 assert.match(api,/views:metric\(null,null/);
 assert.match(api,/engagement:metric\(null,null/);
 assert.match(api,/reference NOT LIKE 'EWM-AUDIT-TEST-%'/);
 assert.match(api,/no figures were assumed/i);
 assert.doesNotMatch(api,/onRequestPost|\bINSERT INTO\b|\bUPDATE\s+\w+\s+SET\b|publishPost\(/i);
});
test("Today-style My Business has seven clear sections and week/month comparison without owner jobs or technical reports",()=>{
 const html=read("crm/business/index.html"),js=read("crm/business/business.mjs");
 for(const id of ["find-customers","social-media","customers-sales","assessments-proposals",
  "installations-aftercare","website-search","business-income","period-week","period-month"])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/crm\/owner-simple\.css\?v=20261109-today1/);
 assert.match(js,/api\/crm\/business-overview\?period=/);
 assert.match(js,/api\/crm\/business-performance/);
 assert.match(js,/Not verified/);
 assert.match(js,/Current recorded total · no period comparison/);
 assert.doesNotMatch(html,/id="ewm-operational-assurance"|data-ewm-private-transfer-status|Do my next job<\/h2>/);
 assert.doesNotMatch(js,/method:"POST"|method:"PUT"|method:"DELETE"|method:"PATCH"/);
});
test("Technical assurance and file receipts remain in their own section inside the SAME CRM",()=>{
 const html=read("crm/system-health/index.html");
 assert.match(html,/id="ewm-operational-assurance"/);
 assert.match(html,/data-ewm-private-transfer-status/);
 assert.match(html,/operational-assurance\.mjs/);
 assert.match(html,/internal-transfer-status\.mjs/);
 assert.match(html,/href="\/crm\/business\//);
 assert.doesNotMatch(html,/chatgpt\.site/);
});
