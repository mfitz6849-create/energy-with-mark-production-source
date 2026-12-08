import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {connectionScopes,recordedLarkHealth,recordedCalendarHealth} from "../../functions/integration-connection-health.mjs";
const NOW=new Date("2026-10-30T04:00:00Z");
const LARK="mail:user_mailbox.message:readonly mail:user_mailbox.folder:read mail:user_mailbox.message.body:read mail:user_mailbox.message:send mail:user_mailbox.message:modify";
const C1="https://www.googleapis.com/auth/calendar.events.freebusy";
const C2="https://www.googleapis.com/auth/calendar.events.owned";
const settings={client_id:"a",client_secret:"b",token_key:"c",allowed_email:"owner@example.test"};
test("calendar full Google OAuth scopes survive parsing, without leaking credentials",()=>{
 assert.deepEqual(connectionScopes(C1+" "+C2),[C1,C2]);
 assert.deepEqual(connectionScopes(JSON.stringify([C1,C2])),[C1,C2]);
 assert.equal(connectionScopes("https://evil.example/openapi").length,0);
 assert.equal(recordedCalendarHealth({status:"connected",provider_email:"owner@example.test",scopes:C1+" "+C2},settings).ready_for_booking_attempt,true);
 assert.equal(recordedCalendarHealth({status:"connected",provider_email:"different@example.test",scopes:C1+" "+C2},settings).ready_for_availability_attempt,false);
 assert.equal(recordedCalendarHealth({status:"connected",provider_email:"owner@example.test",scopes:C1},settings).ready_for_booking_attempt,false);
});
test("Lark connection status fails closed on revoked scope or expired refresh credentials",()=>{
 const base={status:"connected",granted_scopes:LARK,refresh_token_expires_at:"2026-12-01T00:00:00Z",last_synced_at:"2026-10-29T04:00:00Z"};
 const ready=recordedLarkHealth(base,true,NOW);
 assert.equal(ready.ready_for_inbox_attempt,true);assert.equal(ready.ready_for_send_attempt,true);
 assert.equal(ready.ready_for_draft_attempt,true);assert.equal(ready.provider_verified_now,false);
 assert.equal(recordedLarkHealth({...base,granted_scopes:LARK.replace("mail:user_mailbox.message:send","")},true,NOW).ready_for_send_attempt,false);
 assert.equal(recordedLarkHealth({...base,refresh_token_expires_at:"2026-10-29T00:00:00Z"},true,NOW).ready_for_inbox_attempt,false);
 assert.equal(recordedLarkHealth(base,false,NOW).ready_for_send_attempt,false);
});
test("Lark inbox GET cannot create or migrate a table, nor write customer records",()=>{
 const source=readFileSync(new URL("../../functions/api/crm/communications/messages.ts",import.meta.url),"utf8");
 assert.match(source,/requireOwner/);
 assert.doesNotMatch(source,/\bCREATE TABLE\b|\bINSERT INTO\b|\bUPDATE\s+\w+\s+SET\b|\bDELETE FROM\b/i);
 assert.match(source,/SELECT message_id/);
});
test("integration register, status routes and owner communication controls consume the common source readiness",()=>{
 const integ=readFileSync(new URL("../../functions/api/crm/integrations.ts",import.meta.url),"utf8");
 const lark=readFileSync(new URL("../../functions/api/crm/communications/status.ts",import.meta.url),"utf8");
 const calendar=readFileSync(new URL("../../functions/api/crm/calendar/status.ts",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../../communications.js",import.meta.url),"utf8");
 assert.match(integ,/recordedLarkHealth/);assert.match(integ,/recordedCalendarHealth/);
 assert.match(integ,/privacy-minimised energy figures without a separate public checkbox/);
 assert.match(integ,/explicitly recorded refusal or withdrawal blocks handoff/);
 assert.match(integ,/no original bill files or customer identifiers are included/);
 assert.match(lark,/message_send_enabled: health.ready_for_send_attempt/);
 assert.match(calendar,/consultation_booking_enabled: health.ready_for_booking_attempt/);
 assert.match(ui,/sendButton.disabled = !data.message_send_enabled/);
 assert.match(ui,/syncButton.disabled = !data.inbox_sync_enabled/);
});
