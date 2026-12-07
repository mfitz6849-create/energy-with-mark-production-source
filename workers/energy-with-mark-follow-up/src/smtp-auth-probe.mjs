// One bounded SMTP 465 TLS login check per day, independent of marketing sends.
 // Stores only the fact/time of authentication, never any password, server
 // greeting, mailbox message or token.
 import {verifyLarkSmtpAuthentication} from './lark-smtp-imap.mjs';
 const KEY='SMTP:AUTH';
 function utcDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value))return NaN;
  return Date.parse(value.replace(' ','T')+'Z');
 }
 export async function runSmtpAuthProbe(env,{connect,now=new Date()}={}){
  if(env?.EWM_SMTP_AUTH_PROBE_ENABLED!=='true')
   return {status:'disabled',authenticated:false};
  if(!env?.DB?.prepare||!env?.EWM_LARK_MAIL_CLIENT_PASSWORD)
   return {status:'credential_or_db_unavailable',authenticated:false};
  if(typeof connect!=='function')return {status:'socket_unavailable',authenticated:false};
  const current=await env.DB.prepare(
   "SELECT page_token,backfill_complete,updated_at FROM lark_mail_folder_sync_state WHERE folder_id=? LIMIT 1")
   .bind(KEY).first();
  const age=now.getTime()-utcDate(current?.updated_at);
  if(current?.page_token==='tls_auth_ok'&&Number(current.backfill_complete)===1&&
     Number.isFinite(age)&&age>=0&&age<24*3600000){
   return {status:'recently_verified',authenticated:true};
  }
  const probe=await verifyLarkSmtpAuthentication({connect,password:env.EWM_LARK_MAIL_CLIENT_PASSWORD});
  if(probe.authenticated!==true)throw Error('smtp_authentication_not_confirmed');
  await env.DB.prepare(`INSERT INTO lark_mail_folder_sync_state
   (folder_id,page_token,backfill_complete,updated_at)
   VALUES (?,'tls_auth_ok',1,CURRENT_TIMESTAMP)
   ON CONFLICT(folder_id) DO UPDATE SET
    page_token='tls_auth_ok',backfill_complete=1,updated_at=CURRENT_TIMESTAMP`)
   .bind(KEY).run();
  return {status:'authenticated',authenticated:true};
 }
