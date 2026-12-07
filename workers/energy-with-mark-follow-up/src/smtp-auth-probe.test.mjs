import test from 'node:test';
 import assert from 'node:assert/strict';
 import {readFileSync} from 'node:fs';
 import {runSmtpAuthProbe} from './smtp-auth-probe.mjs';
 import {runScheduledAcquisitionOutreach} from './index.js';

 function transport(){
  let controller,closed=false;
  const commands=[],send=s=>controller.enqueue(new TextEncoder().encode(s));
  const readable=new ReadableStream({start(c){controller=c;send('220 smtp ready\r\n');}});
  const writable=new WritableStream({write(data){
   const v=new TextDecoder().decode(data);commands.push(v);
   if(v.startsWith('EHLO'))send('250-lark\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 1024\r\n');
   else if(v.startsWith('AUTH PLAIN'))send('235 Authenticated\r\n');
   else if(v.startsWith('QUIT'))send('221 Bye\r\n');
   else throw Error('forbidden_smtp_command');
  }});
  const socket={opened:Promise.resolve(),readable,writable,
   close:async()=>{if(!closed){closed=true;controller.close();}}};
  return {connect:()=>socket,commands};
 }
 test('authentication probe writes only a nonsecret status and does not submit messages',async()=>{
  let record=null;
  const DB={prepare(sql){return {bind(...params){return {
   async first(){return record;},
   async run(){record={page_token:'tls_auth_ok',backfill_complete:1,
    updated_at:new Date().toISOString().replace('T',' ').slice(0,19)};return {meta:{changes:1}};}
  };}};}};
  const env={DB,EWM_LARK_MAIL_CLIENT_PASSWORD:'fake-app-password',
   EWM_SMTP_AUTH_PROBE_ENABLED:'true',ACQUISITION_OUTREACH_ENABLED:'false'};
  const s=transport();
  const result=await runSmtpAuthProbe(env,{connect:s.connect});
  assert.equal(result.status,'authenticated');
  assert.equal(record.page_token,'tls_auth_ok');
  assert.equal(s.commands.length,3);
  assert.equal(s.commands.some(x=>x.startsWith('MAIL')||x.startsWith('RCPT')||x.startsWith('DATA')),false);
  const retry=await runSmtpAuthProbe(env,{connect:()=>{throw Error('should_not_reauthenticate');}});
  assert.equal(retry.status,'recently_verified');
  assert.equal(retry.authenticated,true);
 });
 test('probe is disabled without explicit flag or credential',async()=>{
  assert.deepEqual(await runSmtpAuthProbe({},{}),{status:'disabled',authenticated:false});
  const res=await runSmtpAuthProbe({EWM_SMTP_AUTH_PROBE_ENABLED:'true'}, {});
  assert.equal(res.status,'credential_or_db_unavailable');
 });
 test('live config keeps prospect sender hard-off during authentication probe',async()=>{
  const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
  assert.equal(config.vars.ACQUISITION_OUTREACH_ENABLED,'false');
  assert.equal(config.vars.EWM_SMTP_AUTH_PROBE_ENABLED,'true');
  const outcome=await runScheduledAcquisitionOutreach({...config.vars,
   EWM_OUTREACH_TRANSPORT:'smtp',EWM_SMTP_SEND_RELEASE:'owner_verified',
   EWM_LARK_MAIL_CLIENT_PASSWORD:'test'},new Date('2026-11-23T00:00:00Z'),false,true);
  assert.equal(outcome.status,'disabled');
  assert.equal(outcome.attempted,0);
 });
