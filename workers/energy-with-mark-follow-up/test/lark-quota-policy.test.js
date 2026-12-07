import test from "node:test";
import assert from "node:assert/strict";
import {quotaBackoff,larkPollDue,utcDatabaseDate,quotaCheck,QUOTA_BACKOFF_MS} from "../src/lark-quota-policy.js";
import {classifyScheduledMailFailure} from "../src/index.js";
const at=(y,m,d,h,mi)=>new Date(Date.UTC(y,m-1,d,h,mi));
test("Lark quota error gets six-hour backoff, not endless every-15m retries",()=>{
 const failed="2026-11-15 23:30:49";
 assert.equal(utcDatabaseDate(failed),Date.parse("2026-11-15T23:30:49Z"));
 assert.equal(quotaBackoff({last_error_code:"mail_99991403",updated_at:failed},at(2026,11,16,0,0)),true);
 assert.equal(quotaBackoff({last_error_code:"mail_99991403",updated_at:failed},at(2026,11,16,5,31)),false);
 assert.equal(quotaBackoff({last_error_code:"mail_99991403",updated_at:"bad"},at(2026,11,16,0,0)),false);
 assert.equal(quotaBackoff({last_error_code:"another_error",updated_at:failed},at(2026,11,16,0,0)),false);
 assert.equal(QUOTA_BACKOFF_MS,21600000);
});
test("quota check inspects database only and makes no Lark API calls",async()=>{
 let reads=0;const row={last_error_code:"mail_99991403",updated_at:"2026-11-15 23:30:49"};
 const db={prepare(s){assert(s.includes("lark_mail_connection"));return {async first(){reads++;return row}}}};
 assert.equal((await quotaCheck(db,at(2026,11,16,0,0))).blocked,true);
 assert.equal(reads,1);
});
test("Melbourne mailbox poll cadence is weekday 30m, off-hours 2h",()=>{
 assert.equal(larkPollDue(new Date("2026-11-15T22:00:00Z")),true); // Monday 09:00 AEDT
 assert.equal(larkPollDue(new Date("2026-11-15T22:15:00Z")),false);
 assert.equal(larkPollDue(new Date("2026-11-15T22:30:00Z")),true);
 assert.equal(larkPollDue(new Date("2026-11-15T18:00:00Z")),false); // Monday 05:00
 assert.equal(larkPollDue(new Date("2026-11-15T17:00:00Z")),true); // Monday 04:00
 assert.equal(larkPollDue(new Date("2026-11-14T05:00:00Z")),true); // Saturday 16:00
 assert.equal(larkPollDue(new Date("2026-11-14T05:15:00Z")),false);
});
test("blocked and not-due states never count as successful mail",()=>{
 assert.equal(classifyScheduledMailFailure("mail_99991403"),"blocked");
 assert.equal(classifyScheduledMailFailure("lark_quota_backoff"),"blocked");
 assert.equal(classifyScheduledMailFailure("mail_poll_not_due"),"deferred");
 assert.equal(classifyScheduledMailFailure("mail_99991679"),"reauthorization_required");
});
