import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync(new URL('../../crm.js',import.meta.url),'utf8');
const helper=src.slice(src.indexOf('function previewFollowUpPayload('),src.indexOf('async function saveFollowUp('));
const ctx=vm.createContext({});vm.runInContext(helper,ctx);
const payload={enquiry_id:'f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9',next_action:'EWM FICTIONAL TEST - INTERNAL FOLLOW UP',next_action_at:'2026-11-02T05:00:00Z',owner_note:'FICTIONAL PREVIEW TEST - INTERNAL FOLLOW-UP ONLY',do_not_contact:false,customer_progress:'bill_needed'};
const preview='integration-one-system-20261.energy-with-mark-business.pages.dev';
test('existing synthetic CRM form sends the four-field Preview edit only when preferences are unchanged',()=>{
 const result=ctx.previewFollowUpPayload(payload,preview,true);
 assert.deepEqual(Object.keys(result),['enquiry_id','next_action','next_action_at','owner_note']);
 assert.equal(result.next_action,payload.next_action);assert.equal(result.owner_note,payload.owner_note);
 assert.equal(Object.keys(payload).length,6);
});
test('Production, other records, deceptive hosts and preference changes retain the normal payload',()=>{
 for(const host of ['energywithmark.com.au','energy-with-mark-business.pages.dev','evil.energy-with-mark-business.pages.dev.evil.example'])assert.equal(ctx.previewFollowUpPayload(payload,host,true),payload);
 assert.equal(ctx.previewFollowUpPayload(payload,preview,false),payload);
 const other={...payload,enquiry_id:'98e40050-b473-4e1e-9046-99f63a1763d4'};
 assert.equal(ctx.previewFollowUpPayload(other,preview,true),other);
});
