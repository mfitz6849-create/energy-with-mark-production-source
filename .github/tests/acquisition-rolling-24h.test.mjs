import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const source = readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js", import.meta.url), "utf8");
const counts = [
  "SELECT COUNT(*) AS total FROM acquisition_outreach_deliveries WHERE status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?)",
  "SELECT campaign_id,COUNT(*) AS attempts FROM acquisition_outreach_deliveries WHERE status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?) GROUP BY campaign_id",
  "SELECT COUNT(*) AS attempts FROM acquisition_outreach_deliveries WHERE campaign_id=? AND status IN ('sent','uncertain','sending') AND datetime(created_at)>=datetime(?)",
];

test("all sender counters compare normalized UTC timestamps to Melbourne midnight", () => {
 for (const query of counts) assert.ok(source.includes(query), "Required cap query was changed: "+query);
 assert.match(source,/melbourneDayStartUtc\(now\)/);
 assert.doesNotMatch(source, /status IN \('sent','uncertain','sending'\) AND created_at>=\?/);
});

test("today's allowance excludes yesterday while counting uncertain reservations and current-day attempts", async () => {
 const {melbourneDayStartUtc}=await import("../../functions/melbourne-send-day.mjs");
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE acquisition_outreach_deliveries (campaign_id TEXT, status TEXT, created_at TEXT)");
 const insert=db.prepare("INSERT INTO acquisition_outreach_deliveries VALUES (?,?,?)");
 insert.run("general","sent","2026-11-16 12:59:59"); // 11:59:59pm Nov 16 AEDT, yesterday
 insert.run("general","sent","2026-11-16 13:00:00"); // Nov 17 Melbourne midnight
 insert.run("gameon","uncertain","2026-11-16 13:15:00");
 insert.run("gameon","sending","2026-11-16 23:30:00");
 insert.run("general","held","2026-11-16 15:30:00");
 const since=melbourneDayStartUtc(new Date("2026-11-17T00:00:00Z"));
 assert.equal(since,"2026-11-16T13:00:00.000Z");
 assert.equal(db.prepare(counts[0]).get(since).total,3);
 assert.deepEqual(Object.fromEntries(db.prepare(counts[1]).all(since).map(x=>[x.campaign_id,x.attempts])),{general:1,gameon:2});
 assert.equal(db.prepare(counts[2]).get("gameon",since).attempts,2);
 db.close();
});

test("Melbourne midnight follows daylight saving with 25 and 23 hour days", async () => {
 const {melbourneDayStartUtc:start}=await import("../../functions/melbourne-send-day.mjs");
 const a=start(new Date("2026-04-04T13:00:00Z"));
 const b=start(new Date("2026-04-05T14:00:00Z"));
 assert.equal(a,"2026-04-04T13:00:00.000Z"); // Sunday Apr 5 00:00 AEDT
 assert.equal(b,"2026-04-05T14:00:00.000Z"); // Monday Apr 6 00:00 AEST
 assert.equal((Date.parse(b)-Date.parse(a))/3600000,25);
 const c=start(new Date("2026-10-03T14:00:00Z"));
 const d=start(new Date("2026-10-04T13:00:00Z"));
 assert.equal(c,"2026-10-03T14:00:00.000Z"); // Sunday Oct 4 00:00 AEST
 assert.equal(d,"2026-10-04T13:00:00.000Z"); // Monday Oct 5 00:00 AEDT
 assert.equal((Date.parse(d)-Date.parse(c))/3600000,23);
 assert.equal(start(new Date("2026-11-16T23:00:00Z")),start(new Date("2026-11-17T05:00:00Z")));
});
test("Melbourne-date source checks remain valid during pre-11am AEDT and pre-10am AEST", async () => {
  const { sourceCheckedWithinWindow }=await import("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js");
  assert.equal(sourceCheckedWithinWindow("2026-11-12T00:00:00.000Z",new Date("2026-11-11T22:30:00Z")),true);
  assert.equal(sourceCheckedWithinWindow("2026-07-12T00:00:00.000Z",new Date("2026-07-11T23:30:00Z")),true);
  assert.equal(sourceCheckedWithinWindow("2026-11-13T00:00:00.000Z",new Date("2026-11-11T22:30:00Z")),false);
  assert.equal(sourceCheckedWithinWindow("2026-11-12T00:00:01.000Z",new Date("2026-11-11T22:30:00Z")),false);
  assert.equal(sourceCheckedWithinWindow("2026-08-01T00:00:00.000Z",new Date("2026-11-12T05:00:00Z")),false);
});

test("approved campaign replenishment uses the same UTC normalisation", () => {
  const drafts=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/approved-campaign-drafts.js",import.meta.url),"utf8");
  assert.match(drafts,/datetime\(created_at\)>=datetime\(\?\)/);
  assert.doesNotMatch(drafts,/CASE WHEN created_at>=\?/);
});

test("only the historical Melbourne UTC-date-boundary holds can be reconsidered", async () => {
  const {wasHeldByMelbourneDateBoundary}=await import("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js");
  assert.equal(wasHeldByMelbourneDateBoundary("2026-11-12T00:00:00.000Z","2026-11-11 22:01:41"),true);
  assert.equal(wasHeldByMelbourneDateBoundary("2026-11-11T00:00:00.000Z","2026-11-10 23:01:38"),true);
  assert.equal(wasHeldByMelbourneDateBoundary("2026-11-11T00:00:00.000Z","2026-11-11 02:01:38"),false);
  assert.equal(wasHeldByMelbourneDateBoundary("2026-11-12T01:00:00.000Z","2026-11-11 22:01:41"),false);
  assert.equal(wasHeldByMelbourneDateBoundary("2026-11-13T00:00:00.000Z","2026-11-11 22:01:41"),false);
});

test("held recovery is restricted to previously unsent owner-policy Game On attempts", () => {
  assert.match(source,/d\.campaign_id='\$\{GAME_ON_CAMPAIGN_ID\}'/);
  assert.match(source,/d\.created_by='system:campaign-autopilot' AND sent.status='held'/);
  assert.match(source,/sent\.error_code='eligibility_changed' AND sent\.provider_draft_id IS NULL/);
  assert.match(source,/sent\.provider_message_id IS NULL AND sent\.sent_at IS NULL/);
  assert.match(source,/wasHeldByMelbourneDateBoundary\(row\.source_checked_at,row\.previous_delivery_created_at\)/);
  assert.match(source,/status='sending',[\s\S]*created_at=CURRENT_TIMESTAMP/);
  assert.match(source,/recovered\.some\(x=>Number\(x\?\.meta\?\.changes\|\|0\)!==1\)/);
});
