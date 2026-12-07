import test from 'node:test';
 import assert from 'node:assert/strict';
 import {readFileSync} from 'node:fs';
 import {runScheduledAcquisitionOutreach} from './index.js';
 const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
 test('read-side IMAP activation leaves Production prospect sending disabled',async()=>{
  assert.equal(config.vars.ACQUISITION_OUTREACH_ENABLED,'false');
  assert.equal(config.vars.EWM_IMAP_INBOUND_ENABLED,'true');
  assert.equal(config.triggers.crons.length,1);
  const result=await runScheduledAcquisitionOutreach({...config.vars,
   EWM_OUTREACH_TRANSPORT:'smtp',EWM_SMTP_SEND_RELEASE:'owner_verified',
   EWM_LARK_MAIL_CLIENT_PASSWORD:'simulated-password'},new Date('2026-11-23T00:00:00Z'),false,true);
  assert.equal(result.status,'disabled');
  assert.equal(result.attempted,0);
 });
 test('inbound-only scheduler is behind explicit flag and is independent of API quota',()=>{
  const scheduler=readFileSync(new URL('./index.js',import.meta.url),'utf8');
  assert.match(scheduler,/env\?\.EWM_IMAP_INBOUND_ENABLED==="true"/);
  assert.match(scheduler,/runImapInboundReconciliation\(env,\{connect,now:new Date\(\)\}\)/);
  assert.match(scheduler,/const smtpRun=await runScheduledAcquisitionOutreach\(env,new Date\(\),false,imapInboundReady\)/);
 });
