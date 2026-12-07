import test from 'node:test';
import assert from 'node:assert/strict';
import {runScheduledAcquisitionOutreach} from './index.js';

const businessHours=new Date('2026-11-23T00:00:00.000Z'); // 11am Melbourne, Monday

test('existing Lark API path remains blocked on missing sent history',async()=>{
 const outcome=await runScheduledAcquisitionOutreach(
  {ACQUISITION_OUTREACH_ENABLED:'true'},businessHours,false);
 assert.equal(outcome.status,'sent_history_incomplete');
 assert.equal(outcome.attempted,0);
});
test('SMTP switch bypasses ONLY Lark API history; missing CRM still blocks',async()=>{
 const outcome=await runScheduledAcquisitionOutreach(
  {ACQUISITION_OUTREACH_ENABLED:'true',EWM_OUTREACH_TRANSPORT:'smtp',
   EWM_IMAP_INBOUND_ENABLED:'true'},businessHours,false,true);
 assert.equal(outcome.status,'database_unavailable');
 assert.equal(outcome.attempted,0);
});
test('global outreach off switch blocks SMTP too',async()=>{
 const outcome=await runScheduledAcquisitionOutreach(
  {ACQUISITION_OUTREACH_ENABLED:'false',EWM_OUTREACH_TRANSPORT:'smtp'},businessHours,false);
 assert.equal(outcome.status,'disabled');
 assert.equal(outcome.attempted,0);
});

test('SMTP mode refuses live sends until separate owner-verified release',async()=>{
 let reads=0;
 const env={
  ACQUISITION_OUTREACH_ENABLED:'true',EWM_OUTREACH_TRANSPORT:'smtp',
  EWM_LARK_MAIL_CLIENT_PASSWORD:'fake-test-password',
  EWM_IMAP_INBOUND_ENABLED:'true',
  DB:{prepare(sql){
   reads++;
   if(!sql.includes('sqlite_master'))throw Error('unsafe_sender_db_read');
   return {bind(){return this;},async all(){return {results:[
    'acquisition_campaigns','acquisition_prospects','acquisition_outreach_drafts',
    'acquisition_outreach_deliveries','acquisition_events'].map(name=>({name}))};}};
  }}
 };
 const outcome=await runScheduledAcquisitionOutreach(env,businessHours,false,true);
 assert.equal(outcome.status,'smtp_live_release_pending');
 assert.equal(outcome.attempted,0);
 assert.equal(reads,1);
});

test('SMTP refuses any send when inbound IMAP has not reconciled in this run',async()=>{
 const env={ACQUISITION_OUTREACH_ENABLED:'true',EWM_OUTREACH_TRANSPORT:'smtp',
  EWM_IMAP_INBOUND_ENABLED:'true',EWM_SMTP_SEND_RELEASE:'owner_verified'};
 const output=await runScheduledAcquisitionOutreach(env,businessHours,false,false);
 assert.equal(output.status,'smtp_inbound_not_reconciled');
 assert.equal(output.attempted,0);
});
test('SMTP refuses any send if inbound IMAP feature is off',async()=>{
 const env={ACQUISITION_OUTREACH_ENABLED:'true',EWM_OUTREACH_TRANSPORT:'smtp',
  EWM_IMAP_INBOUND_ENABLED:'false',EWM_SMTP_SEND_RELEASE:'owner_verified'};
 const output=await runScheduledAcquisitionOutreach(env,businessHours,false,true);
 assert.equal(output.status,'smtp_inbound_not_reconciled');
 assert.equal(output.attempted,0);
});
