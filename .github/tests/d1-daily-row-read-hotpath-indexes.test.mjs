import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const sql=readFileSync(new URL("../../migrations/0037_d1_daily_row_read_hotpath_indexes.sql",import.meta.url),"utf8");
const prospect=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js",import.meta.url),"utf8");
const recovery=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/gameon-club-recovery.js",import.meta.url),"utf8");
const approved=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/approved-campaign-drafts.js",import.meta.url),"utf8");
test("Additive D1 indexes match the expressions causing repeated full scans",()=>{
 assert.match(sql,/ON acquisition_prospects\(lower\(trim\(organization_name\)\)\)/);
 assert.match(sql,/ON acquisition_events\(campaign_id,event_type,occurred_at\)/);
 assert.match(sql,/ON acquisition_outreach_deliveries\(prospect_id,status\)/);
 assert.match(sql,/ON lark_mail_messages\(lower\(from_email\)\)/);
 assert.match(sql,/ON lark_mail_messages\(folder_id\)/);
 assert.match(prospect,/lower\(contact_email\)=\? OR lower\(trim\(organization_name\)\)=lower\(trim\(\?\)\)/);
 assert.match(recovery,/event_type IN \('unsubscribed','bounce','provider_blocked'\)/);
 assert.match(approved,/event_type IN \('unsubscribed','bounce','provider_blocked'\)/);
});
test("The emergency migration is strictly index-only and idempotent",()=>{
 assert.equal((sql.match(/CREATE INDEX IF NOT EXISTS/g)||[]).length,5);
 assert.doesNotMatch(sql,/\b(?:DROP|DELETE|UPDATE|INSERT|REPLACE|ALTER|CREATE TABLE)\b/i);
});
