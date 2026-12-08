import test from 'node:test';
 import assert from 'node:assert/strict';
 import {DatabaseSync} from 'node:sqlite';
 import {readLarkImapInbox} from './lark-imap-inbox.mjs';
 import {parseInboundMime} from './imap-inbound-mime.mjs';
 import {parseSmtpDeliveryNotice,processSmtpDeliveryNotice} from './smtp-inbound-bounce.mjs';
 import {runImapInboundReconciliation} from './imap-inbound-reconcile.mjs';
 const enc=new TextEncoder();
 const instant=new Date('2026-11-22T00:10:00Z');
 const rfc='<ewm.123e4567e89b42d3a456426614174000@energywithmark.com.au>';
 const rawReply='From: Club <club@example.com>\r\nTo: Mark <mark@energywithmark.com.au>\r\n'+
  'Subject: Please unsubscribe\r\nMessage-ID: <club-reply-123@example.com>\r\n'+
  'Content-Type: text/plain; charset=UTF-8\r\n\r\nPlease unsubscribe me.';
 function server(messages,{validity='123',fragment=true}={}){
  let controller,closed=false;
  const transcript=[];
  const send=(s)=>controller.enqueue(enc.encode(s));
  const readable=new ReadableStream({start(c){controller=c;send('* OK Lark Mail IMAP\r\n');}});
  const writable=new WritableStream({write(bytes){
   const command=new TextDecoder().decode(bytes);
   transcript.push(command);
   const m=/^(ewm\d{4})\s+(.+)\r\n$/s.exec(command);
   if(!m)throw Error('bad_command');
   const [_,tag,cmd]=m;
   if(cmd.startsWith('EXAMINE')){
    send('* 3 EXISTS\r\n* OK [UIDVALIDITY '+validity+'] valid\r\n'+tag+' OK selected\r\n');
   }else if(cmd.startsWith('UID SEARCH')){
    send('* SEARCH '+messages.map(x=>x.uid).join(' ')+'\r\n'+tag+' OK done\r\n');
   }else if(cmd.startsWith('UID FETCH')){
    const uid=+/\bUID FETCH (\d+)/.exec(cmd)[1];
    const message=messages.find(x=>x.uid===uid);
    if(!message){send(tag+' NO missing\r\n');return;}
    const data=enc.encode(message.raw);
    if(cmd.includes('RFC822.SIZE')){
     send('* 2 FETCH (UID '+uid+' RFC822.SIZE '+(message.reportedSize||data.length)+')\r\n'+tag+' OK size done\r\n');
     return;
    }
    if(cmd.includes('HEADER.FIELDS')){
     const fallback=message.raw.split(/\r\n\r\n|\n\n/)[0]+"\r\n\r\n";
     const header=message.headerReport??fallback;
     const payload=enc.encode(header);
     send('* 2 FETCH (UID '+uid+' BODY[HEADER.FIELDS (FROM SUBJECT AUTO-SUBMITTED CONTENT-TYPE MESSAGE-ID)] {'+payload.length+'}\r\n');
     controller.enqueue(payload);
     send(')\r\n'+tag+' OK header done\r\n');
     return;
    }
    if(cmd.includes('BODYSTRUCTURE')){
     const structure=message.bodyStructure;
     if(!structure){send(tag+' NO BODYSTRUCTURE unavailable\r\n');return;}
     send('* 2 FETCH (UID '+uid+' BODYSTRUCTURE '+structure+')\r\n'+tag+' OK structure done\r\n');
     return;
    }
    const section=/BODY\.PEEK\[(\d+(?:\.\d+)*)\]/.exec(cmd);
    if(section){
     const content=message.parts?.[section[1]];
     if(typeof content!=='string'){send(tag+' NO MIME part missing\r\n');return;}
     const data=enc.encode(content);
     send('* 2 FETCH (UID '+uid+' BODY['+section[1]+'] {'+data.length+'}\r\n');
     controller.enqueue(data);
     send(')\r\n'+tag+' OK part fetched\r\n');
     return;
    }
    if(cmd.includes('UID INTERNALDATE')&&!cmd.includes('BODY.PEEK')){
     const date=message.metadataDate==='present'||message.dateMode!=='missing';
     const metaUid=message.metadataUid==='omit'?'':('UID '+(message.metadataUid==='wrong'?uid+1:uid)+' ');
     const metadata='* 2 FETCH ('+metaUid+'INTERNALDATE '+(date?'"'+(message.internalDateValue||'22-Nov-2026 10:20:00 +1100')+'"':'NIL')+')\r\n';
     const extra=message.metadataExtra===true?'* 3 FETCH (UID 999 INTERNALDATE "22-Nov-2026 10:20:00 +1100")\r\n':'';
     send(metadata+extra+tag+' OK date done\r\n');
     return;
    }
    const internal='INTERNALDATE "'+(message.internalDateValue||'22-Nov-2026 10:20:00 +1100')+'"';
    const dateMode=message.dateMode||'before';
    const h='* 2 FETCH (UID '+uid+' '+(dateMode==='before'?internal+' ':'')+'BODY[] {'+data.length+'}\r\n';
    send(h);
    if(fragment){
     controller.enqueue(data.slice(0,8));
     controller.enqueue(data.slice(8,Math.floor(data.length/2)));
     controller.enqueue(data.slice(Math.floor(data.length/2)));
    }else controller.enqueue(data);
    const suffix=dateMode==='after'?' '+internal+')':')';
    send(suffix+'\r\n'+tag+' OK done\r\n');
   }else send(tag+' OK done\r\n');
  }});
  const socket={opened:Promise.resolve(),readable,writable,close:async()=>{if(!closed){closed=true;controller.close();}}};
  return {connect:()=>socket,transcript};
 }
 test('IMAP reads literal bytes across network chunks without marking mail read',async()=>{
  const s=server([{uid:51,raw:rawReply}]);
  const result=await readLarkImapInbox({connect:s.connect,password:'dummy-app-pass',now:instant});
  assert.equal(result.uidvalidity,'123');
  assert.equal(result.messages[0].uid,51);
  assert.equal(result.messages[0].raw,rawReply);
  assert.equal(result.messages[0].receivedAt,'2026-11-21T23:20:00.000Z');
  assert.equal(s.transcript.some(x=>/\bSTORE\b|\bSELECT\b/.test(x)),false);
  assert.equal(s.transcript.some(x=>x.includes('BODY.PEEK[]')),true);
 });
 test('UID cursor skips old mail and UIDVALIDITY change fails closed',async()=>{
  const s=server([{uid:5,raw:rawReply},{uid:6,raw:rawReply}]);
  const result=await readLarkImapInbox({connect:s.connect,password:'secret',checkpoint:{uidvalidity:'123',lastUid:5},now:instant});
  assert.deepEqual(result.messages.map(x=>x.uid),[6]);
  const changed=server([{uid:6,raw:rawReply}],{validity:'124'});
  await assert.rejects(readLarkImapInbox({connect:changed.connect,password:'secret',
   checkpoint:{uidvalidity:'123',lastUid:5},now:instant}),/imap_uidvalidity_changed/);
 });
 test('MIME parser decodes base64 multipart opt-out without reading attachment',async()=>{
  const b64=btoa('Please unsubscribe me.');
  const msg='From: "Club manager" <club@example.com>\r\nTo: mark@energywithmark.com.au\r\n'+
   'Subject: =?UTF-8?B?UGxlYXNlIHJlbW92ZQ==?=\r\nMessage-ID: <reply@example.com>\r\n'+
   'Content-Type: multipart/mixed; boundary="BOUND"\r\n\r\n--BOUND\r\n'+
   'Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+b64+
   '\r\n--BOUND\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment\r\n\r\nprivatebytes\r\n--BOUND--';
  const parsed=await parseInboundMime(msg,instant.toISOString());
  assert.equal(parsed.head_from.mail_address,'club@example.com');
  assert.match(parsed.body,/Please unsubscribe me/);
  assert.equal(parsed.body.includes('privatebytes'),false);
  assert.equal(parsed.subject,'Please remove');
  assert.match(parsed.message_id,/^imap:[a-f0-9]{64}$/);
 });
 test('Ambiguous sender or unreadable MIME is not silently classified',async()=>{
  await assert.rejects(()=>parseInboundMime('From: a@example.com, b@example.com\r\nSubject: xx\r\n\r\nReply',instant.toISOString()),/imap_sender_ambiguous/);
  await assert.rejects(()=>parseInboundMime('From: a@example.com\r\nContent-Type: application/pdf\r\n\r\nbinarypdf',instant.toISOString()),/imap_mime_no_readable_text/);
 });
 test('SMTP DSN needs original RFC id and verified mailer identity',()=>{
  const body='Final-Recipient: rfc822; club@example.com\r\nOriginal-Message-ID: '+rfc+
   '\r\nStatus: 5.1.1\r\nDiagnostic-Code: smtp; 550 5.1.1 User unknown';
  const notice={head_from:{mail_address:'mailer-daemon@larksuite.com'},subject:'Delivery failed',body};
  const parsed=parseSmtpDeliveryNotice(notice);
  assert.equal(parsed.matched,true);
  assert.equal(parsed.failure.disposition,'permanent');
  assert.equal(parseSmtpDeliveryNotice({...notice,body:body.replace(rfc,'<other@domain.com>')}).matched,false);
  assert.equal(parseSmtpDeliveryNotice({...notice,head_from:{mail_address:'postmaster@evil.example'}}).matched,false);
 });
 function fixture({withSend=false}={}){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec(`CREATE TABLE lark_mail_folder_sync_state(folder_id TEXT PRIMARY KEY,page_token TEXT,backfill_complete INTEGER,updated_at TEXT);
   CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,contact_email TEXT,campaign_id TEXT,
     crm_person_id TEXT,contact_suppressed INTEGER DEFAULT 0,status TEXT DEFAULT 'qualified',updated_at TEXT);
   CREATE TABLE acquisition_campaigns(id TEXT PRIMARY KEY);
   CREATE TABLE acquisition_outreach_drafts(id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,
     follow_up_number INTEGER DEFAULT 0,status TEXT);
   CREATE TABLE acquisition_outreach_deliveries(id TEXT PRIMARY KEY,draft_id TEXT,prospect_id TEXT,
     campaign_id TEXT,provider TEXT,status TEXT,provider_message_id TEXT,sent_at TEXT);
   CREATE TABLE acquisition_events(id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,crm_person_id TEXT,
     event_type TEXT,evidence_class TEXT,source_reference TEXT,details_json TEXT,
     idempotency_key TEXT UNIQUE,created_by TEXT,occurred_at TEXT);
   CREATE TABLE people(id TEXT,email TEXT,do_not_contact INTEGER DEFAULT 0);
   CREATE TABLE enquiries(id TEXT,email TEXT,marketing_consent INTEGER,marketing_consent_recorded_at TEXT);
   CREATE TABLE lark_mail_messages(message_id TEXT PRIMARY KEY,thread_id TEXT,folder_id TEXT,subject TEXT,
     from_email TEXT,from_name TEXT,to_json TEXT,received_at TEXT,body_text TEXT,
     attachments_json TEXT,person_id TEXT,enquiry_id TEXT,synced_at TEXT);`);
  sqlite.prepare("INSERT INTO acquisition_prospects(id,contact_email,campaign_id) VALUES ('p1','club@example.com','gameon')").run();
  sqlite.prepare("INSERT INTO acquisition_campaigns(id) VALUES ('gameon')").run();
  sqlite.prepare("INSERT INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,follow_up_number,status) VALUES ('draft','p1','gameon',1,'review_ready')").run();
  if(withSend){
   sqlite.prepare("INSERT INTO acquisition_outreach_deliveries(id,draft_id,prospect_id,campaign_id,provider,status,sent_at) VALUES('delivery','draft','p1','gameon','lark_mail','sent','2026-11-21T20:00:00Z')").run();
   sqlite.prepare("INSERT INTO acquisition_events(id,prospect_id,campaign_id,event_type,evidence_class,source_reference,details_json,idempotency_key) VALUES('event','p1','gameon','message_sent','provider_confirmed',?,?,?)")
    .run(rfc,JSON.stringify({provider:'lark_smtp',rfc_message_id:rfc}),"acq-sent:draft");
  }
  const DB={prepare(sql){
   const stmt=sqlite.prepare(sql);
   return {bind(...args){return {
    async first(){return stmt.get(...args)||null;},
    async all(){return {results:stmt.all(...args)};},
    async run(){return {meta:{changes:stmt.run(...args).changes}};}
   };}};
  }};
  return {env:{DB,EWM_IMAP_INBOUND_ENABLED:'true',EWM_LARK_MAIL_CLIENT_PASSWORD:'fake-secret'},sqlite};
 }
 test('Unsubscribe is reconciled in CRM and durable cursor advances idempotently',async()=>{
  const {env,sqlite}=fixture();
  const s=server([{uid:51,raw:rawReply}]);
  const r=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
  assert.equal(r.ready,true);
  assert.equal(r.processed,1);
  assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
  assert.equal(sqlite.prepare("SELECT status FROM acquisition_outreach_drafts WHERE id='draft'").get().status,'held');
  assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:51');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1);
  const s2=server([{uid:51,raw:rawReply}]);
  const second=await runImapInboundReconciliation(env,{connect:s2.connect,now:instant});
  assert.equal(second.processed,0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1);
  sqlite.close();
 });
 test('Exact SMTP permanent bounce is recorded and suppresses only matched recipient',async()=>{
  const {env,sqlite}=fixture({withSend:true});
  const body='Final-Recipient: rfc822; club@example.com\r\nOriginal-Message-ID: '+rfc+
    '\r\nStatus: 5.1.1\r\nDiagnostic-Code: smtp; 550 5.1.1 User unknown';
  const notice='From: Mailer <mailer-daemon@larksuite.com>\r\nSubject: Delivery failed\r\n'+
   'Content-Type: text/plain; charset=utf-8\r\n\r\n'+body;
  const s=server([{uid:60,raw:notice}]);
  const r=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
  assert.equal(r.ready,true);
  assert.equal(r.bounces,1);
  assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='bounce'").get().n,1);
  sqlite.close();
 });
 test('Unmatched SMTP bounce is held for review while later safe mail progresses',async()=>{
  const {env,sqlite}=fixture();
  const body='Final-Recipient: rfc822; club@example.com\r\nOriginal-Message-ID: '+rfc+
    '\r\nStatus: 5.1.1\r\nDiagnostic-Code: smtp; 550 5.1.1 User unknown';
  const notice='From: Mailer <mailer-daemon@larksuite.com>\r\nSubject: Delivery failed\r\n\r\n'+body;
  const unrelated='From: Unknown <unknown@example.com>\r\nTo: mark@energywithmark.com.au\r\nSubject: Hello\r\n\r\nJust checking in.';
  const s=server([{uid:60,raw:notice},{uid:61,raw:unrelated}]);
  const result=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
  assert.equal(result.processed,2);
  assert.equal(result.held,1);
  assert.equal(result.ready,false,'Unmatched bounce must prohibit SMTP sending');
  assert.equal(result.pending_review,true);
  assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:61');
  assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:60'").get().page_token,
   'review:imap_delivery_notice_requires_review');
  assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,0,
   'An unmatched notice never suppresses the wrong prospect');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='bounce'").get().n,0);
  assert.equal(s.transcript.some(x=>/\bSTORE\b|\bSELECT\b/.test(x)),false,'IMAP access stays read-only');
  sqlite.close();
 });


test('RFC multipart/report DSN extracts exact bounce evidence from safe parts only',async()=>{
 const diagnostic=[
  'Reporting-MTA: dns; smtp.larksuite.com',
  '',
  'Final-Recipient: rfc822; club@example.com',
  'Action: failed',
  'Status: 5.1.1',
  'Diagnostic-Code: smtp; 550 5.1.1 User unknown'
 ].join('\r\n');
 const original=[
  'From: mark@energywithmark.com.au',
  'To: club@example.com',
  'Subject: Business advice',
  'Message-ID: '+rfc,
  'Content-Type: text/plain',
  '',
  'PRIVATE ORIGINAL PROSPECT EMAIL CONTENT MUST NOT BE INGESTED'
 ].join('\r\n');
 const mime=[
  'From: Lark postmaster <mailer-daemon@larksuite.com>',
  'To: mark@energywithmark.com.au',
  'Subject: Delivery failure',
  'Content-Type: multipart/report; report-type=delivery-status; boundary="DSN-B1"',
  '',
  '--DSN-B1',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Your message could not be delivered.',
  '--DSN-B1',
  'Content-Type: message/delivery-status',
  '',
  diagnostic,
  '--DSN-B1',
  'Content-Type: message/rfc822',
  'Content-Disposition: attachment; filename="original.eml"',
  '',
  original,
  '--DSN-B1--'
 ].join('\r\n');
 const parsed=await parseInboundMime(mime,instant.toISOString());
 assert.match(parsed.body,/Final-Recipient: rfc822; club@example.com/);
 assert.match(parsed.body,/Diagnostic-Code: smtp; 550 5.1.1/);
 assert.match(parsed.body,/Original-Message-ID: <ewm\./);
 assert.equal(parsed.body.includes('PRIVATE ORIGINAL PROSPECT EMAIL CONTENT'),false);
 const result=parseSmtpDeliveryNotice(parsed);
 assert.equal(result.checked,true);
 assert.equal(result.matched,true);
 assert.equal(result.recipient,'club@example.com');
 assert.equal(result.rfcId,rfc);
 assert.equal(result.failure.disposition,'permanent');
});

test('ordinary multipart messages cannot inject original RFC evidence by attachment',async()=>{
 const mime=[
  'From: a@example.com',
  'Subject: Hello',
  'Content-Type: multipart/mixed; boundary="X"',
  '',
  '--X',
  'Content-Type: text/plain',
  '',
  'Hello there.',
  '--X',
  'Content-Type: message/rfc822',
  'Content-Disposition: attachment',
  '',
  'Message-ID: '+rfc,
  '',
  'Sensitive original body',
  '--X--'
 ].join('\r\n');
 const parsed=await parseInboundMime(mime,instant.toISOString());
 assert.equal(parsed.body,'Hello there.');
 assert.equal(parsed.body.includes(rfc),false);
});

test('Oversized Inbox email is held durably while later small mail is reconciled',async()=>{
 const {env,sqlite}=fixture();
 const s=server([{uid:39,raw:rawReply,reportedSize:8388608},{uid:40,raw:rawReply}]);
 const first=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(first.processed,2);
 assert.equal(first.held,1);
 assert.equal(first.ready,false);
 assert.equal(first.pending_review,true);
 assert.equal(first.status,'oversize_holds_pending');
 assert.equal(s.transcript.some(x=>x.includes('UID FETCH 39')&&x.includes('BODY.PEEK[]')),false);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:39'").get().page_token,'oversize:8388608');
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:40');
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 const s2=server([{uid:39,raw:rawReply,reportedSize:8388608},{uid:40,raw:rawReply}]);
 const second=await runImapInboundReconciliation(env,{connect:s2.connect,now:instant});
 assert.equal(second.processed,0);
 assert.equal(second.ready,false,'Old oversized mail must keep SMTP send release blocked');
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM lark_mail_folder_sync_state WHERE folder_id LIKE 'IMAP:HOLD:%'").get().n,1);
 assert.equal(s2.transcript.some(x=>x.includes('UID FETCH')),false);
 sqlite.close();
});
test('Multiple oversized Inbox emails cannot be silently marked reconciled',async()=>{
 const {env,sqlite}=fixture();
 const s=server([{uid:71,raw:rawReply,reportedSize:1000000},{uid:72,raw:rawReply,reportedSize:2000000}]);
 const result=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(result.processed,2);
 assert.equal(result.held,2);
 assert.equal(result.ready,false);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM lark_mail_folder_sync_state WHERE folder_id LIKE 'IMAP:HOLD:%'").get().n,2);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,0,
  'An oversized message cannot silently trigger opt-out without content');
 sqlite.close();
});

test('IMAP accepts RFC-valid INTERNALDATE after the literal instead of before it',async()=>{
 const s=server([{uid:87,raw:rawReply,dateMode:'after'}]);
 const found=await readLarkImapInbox({connect:s.connect,password:'test',now:instant});
 assert.equal(found.messages.length,1);
 assert.equal(found.messages[0].raw,rawReply);
 assert.equal(found.messages[0].receivedAt,'2026-11-21T23:20:00.000Z');
 assert.equal(found.messages[0].unreadable,undefined);
 assert.equal(s.transcript.some(x=>x.includes('STORE ')),false);
});

test('IMAP missing server date is a durable unresolved hold, not a fabricated timestamp',async()=>{
 const {env,sqlite}=fixture();
 const s=server([{uid:88,raw:rawReply,dateMode:'missing'},{uid:89,raw:rawReply}]);
 const outcome=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(outcome.processed,2);
 assert.equal(outcome.held,1);
 assert.equal(outcome.ready,false);
 assert.equal(outcome.pending_review,true);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:88'").get().page_token,'missing_internaldate');
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:89');
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 sqlite.close();
});

test('IMAP missing combined-fetch date is recovered from metadata-only UID FETCH',async()=>{
 const s=server([{uid:92,raw:rawReply,dateMode:'missing',metadataDate:'present'}]);
 const batch=await readLarkImapInbox({connect:s.connect,password:'fake',now:instant});
 assert.equal(batch.messages[0].receivedAt,'2026-11-21T23:20:00.000Z');
 assert.equal(batch.messages[0].unreadable,undefined);
 assert.equal(s.transcript.some(x=>x.includes('UID FETCH 92 (UID INTERNALDATE)')),true);
 assert.equal(s.transcript.filter(x=>x.includes('BODY.PEEK[]')).length,1);
});
test('A saved missing-date IMAP hold can be re-read and reconciled without moving cursor backwards',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:HOLD:123:55','missing_internaldate',0,'2026-11-20 00:00:00')").run();
 const s=server([{uid:55,raw:rawReply,dateMode:'missing',metadataDate:'present'}]);
 const out=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(out.recovered,1);
 assert.equal(out.processed,0);
 assert.equal(out.ready,true);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:100');
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:55'").get().backfill_complete,1);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1);
 sqlite.close();
});
test('An unrecoverable held timestamp cannot silently release prospect sending',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:HOLD:123:55','missing_internaldate',0,'2026-11-20 00:00:00')").run();
 const s=server([{uid:55,raw:rawReply,dateMode:'missing'}]);
 const out=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(out.recovered,0);
 assert.equal(out.ready,false);
 assert.equal(out.pending_review,true);
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:55'").get().backfill_complete,0);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,0);
 sqlite.close();
});

test('16-message bounded backfill keeps the seventeenth UID pending for next Cron',async()=>{
 const rows=Array.from({length:17},(_,index)=>({
  uid:index+1,
  raw:rawReply.replace('<club-reply-123@example.com>','<club-reply-'+(index+1)+'@example.com>')
 }));
 const s=server(rows);
 const batch=await readLarkImapInbox({connect:s.connect,password:'dummy',now:instant});
 assert.equal(batch.messages.length,16);
 assert.equal(batch.remaining,1,'A partial Inbox batch must never advertise readiness');
 assert.deepEqual(batch.messages.map(x=>x.uid),Array.from({length:16},(_,i)=>i+1));
 assert.equal(s.transcript.filter(x=>x.includes('BODY.PEEK[]')).length,16);
 assert.equal(s.transcript.some(x=>x.includes('UID FETCH 17 ')),false);
 const next=server(rows);
 const finalBatch=await readLarkImapInbox({
  connect:next.connect,password:'dummy',checkpoint:{uidvalidity:'123',lastUid:16},now:instant
 });
 assert.deepEqual(finalBatch.messages.map(x=>x.uid),[17]);
 assert.equal(finalBatch.remaining,0);
});

test('Lark metadata-only UID FETCH can omit UID in a single unambiguous date response',async()=>{
 const s=server([{uid:94,raw:rawReply,dateMode:'missing',metadataDate:'present',metadataUid:'omit'}]);
 const found=await readLarkImapInbox({connect:s.connect,password:'test',now:instant});
 assert.equal(found.messages[0].uid,94);
 assert.equal(found.messages[0].receivedAt,'2026-11-21T23:20:00.000Z');
 assert.equal(found.messages[0].unreadable,undefined);
 assert.equal(s.transcript.some(x=>x.includes('UID FETCH 94 (UID INTERNALDATE)')),true);
});
test('Lark metadata-only date response with mismatching UID fails closed',async()=>{
 const s=server([{uid:94,raw:rawReply,dateMode:'missing',metadataDate:'present',metadataUid:'wrong'}]);
 await assert.rejects(
  readLarkImapInbox({connect:s.connect,password:'test',now:instant}),
  /imap_date_metadata_uid_mismatch/
 );
});
test('Multiple metadata-only FETCH date responses cannot be attributed to an Inbox UID',async()=>{
 const s=server([{uid:94,raw:rawReply,dateMode:'missing',metadataDate:'present',metadataUid:'omit',metadataExtra:true}]);
 await assert.rejects(
  readLarkImapInbox({connect:s.connect,password:'test',now:instant}),
  /imap_date_metadata_ambiguous/
 );
});

test('unreadable IMAP date emits one bounded shape-only diagnostic without sender content',async()=>{
 const s=server([
  {uid:95,raw:rawReply,dateMode:'missing'},
  {uid:96,raw:rawReply,dateMode:'missing'}
 ]);
 const captured=[],original=console.warn;
 try{
  console.warn=(...args)=>captured.push(args);
  const batch=await readLarkImapInbox({connect:s.connect,password:'test-only',now:instant});
  assert.equal(batch.messages.length,2);
  assert.equal(batch.messages[0].reason,'missing_internaldate');
  assert.equal(batch.messages[1].reason,'missing_internaldate');
 }finally{console.warn=original;}
 const logs=captured.filter(args=>args[0]==='ewm_imap_date_protocol_shape');
 assert.equal(logs.length,1);
 const details=JSON.parse(logs[0][1]);
 assert.deepEqual(Object.keys(details).sort(),[
  'body_response_had_date_token','metadata_fetch_lines','metadata_candidates',
  'metadata_echoed_uid','metadata_quoted_date','metadata_date_nil'
 ].sort());
 assert.equal(details.metadata_date_nil,true);
 const emitted=JSON.stringify(logs);
 assert.equal(emitted.includes('club@example.com'),false);
 assert.equal(emitted.includes('fake-test'),false);
 assert.equal(emitted.includes('22-Nov-2026'),false);
});

test('strict IMAP parser accepts validated gateway timestamp variants without guessing',async()=>{
 const cases=[
  ['22-Nov-2026 10:20:00 +1100','2026-11-21T23:20:00.000Z'],
  ['22-Nov-2026 10:20:00 +11:00','2026-11-21T23:20:00.000Z'],
  ['Sun, 22 Nov 2026 10:20:00 +1100','2026-11-21T23:20:00.000Z'],
  ['2026-11-22T10:20:00+11:00','2026-11-21T23:20:00.000Z'],
  ['2026-11-22 10:20:00 +1100','2026-11-21T23:20:00.000Z'],
  ['22-Nov-2026 10:20:00 GMT','2026-11-22T10:20:00.000Z'],
  ['22-Nov-2026 10:20:00.123 +1100','2026-11-21T23:20:00.123Z']
 ];
 for(const [internalDateValue,expected] of cases){
  const s=server([{uid:121,raw:rawReply,dateMode:'missing',
   metadataDate:'present',internalDateValue,metadataUid:'omit'}]);
  const result=await readLarkImapInbox({connect:s.connect,password:'fake',now:instant});
  assert.equal(result.messages[0].receivedAt,expected,internalDateValue);
  assert.equal(result.messages[0].unreadable,undefined,internalDateValue);
 }
});
test('strict IMAP parser holds invalid calendar dates and timezone offsets',async()=>{
 for(const internalDateValue of [
  '31-Feb-2026 10:20:00 +1100',
  '22-Nov-2026 10:20:00 +1459',
  '22-Nov-2026 24:20:00 +1100',
  '22-Nov-2026 10:20:00',
  'arbitrary server date'
 ]){
  const s=server([{uid:122,raw:rawReply,dateMode:'missing',
   metadataDate:'present',internalDateValue}]);
  const original=console.warn;console.warn=()=>{};
  try{
   const result=await readLarkImapInbox({connect:s.connect,password:'fake',now:instant});
   assert.equal(result.messages[0].reason,'missing_internaldate',internalDateValue);
  }finally{console.warn=original;}
 }
});

test('Lark numeric IMAP server dates accept only exact seconds or milliseconds',async()=>{
 for(const [internalDateValue,expected] of [
  ['1609459200','2021-01-01T00:00:00.000Z'],
  ['1609459200000','2021-01-01T00:00:00.000Z'],
  ['1609459200123','2021-01-01T00:00:00.123Z']
 ]){
  const s=server([{uid:131,raw:rawReply,dateMode:'missing',metadataDate:'present',
   internalDateValue}]);
  const outcome=await readLarkImapInbox({connect:s.connect,password:'test',now:instant});
  assert.equal(outcome.messages[0].receivedAt,expected);
  assert.equal(outcome.messages[0].unreadable,undefined);
 }
});
test('Lark numeric IMAP server dates reject ambiguous, negative and out-of-range timestamps',async()=>{
 for(const internalDateValue of [
  '16094592000','160945920000','0000000000','9999999999',
  '9999999999999','-1609459200','1609459200.00'
 ]){
  const s=server([{uid:132,raw:rawReply,dateMode:'missing',metadataDate:'present',internalDateValue}]);
  const original=console.warn;console.warn=()=>{};
  try{
   const out=await readLarkImapInbox({connect:s.connect,password:'test',now:instant});
   assert.equal(out.messages[0].reason,'missing_internaldate',internalDateValue);
  }finally{console.warn=original;}
 }
});


test('Up to three historical missing-date holds reconcile without touching the fourth',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 const stmt=sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES(?,?,0,'2026-11-20 00:00:00')");
 for(const uid of [51,52,53,54])stmt.run('IMAP:HOLD:123:'+uid,'missing_internaldate');
 const s=server([51,52,53,54].map(uid=>({
  uid,raw:rawReply.replace('club-reply-123','club-reply-'+uid),
  dateMode:'missing',metadataDate:'present'
 })));
 const result=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(result.processed,0);
 assert.equal(result.recovered,3);
 assert.equal(result.ready,false);
 assert.equal(result.pending_review,true);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:100');
 for(const uid of [51,52,53])
  assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id=?").get('IMAP:HOLD:123:'+uid).backfill_complete,1);
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:54'").get().backfill_complete,0);
 assert.equal(s.transcript.filter(line=>line.includes('BODY.PEEK[]')).length,3);
 assert.equal(s.transcript.some(line=>line.includes('UID FETCH 54 ')),false);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 sqlite.close();
});
test('Read-only IMAP review refuses four UIDs even if supplied by a caller',async()=>{
 const s=server([]);
 await assert.rejects(
  readLarkImapInbox({connect:s.connect,password:'test',now:instant,
   checkpoint:{uidvalidity:'123',lastUid:100},
   reviewUids:[51,52,53,54]}),
  /imap_review_uid_invalid/
 );
 assert.equal(s.transcript.some(line=>line.includes('BODY.PEEK[]')),false);
});


test('Unparseable MIME is durably held without blocking a later valid unsubscribe',async()=>{
 const {env,sqlite}=fixture();
 const bad='From: unknown@example.com\r\nContent-Type: application/pdf\r\n\r\nBinary-content';
 const s=server([{uid:71,raw:bad},{uid:72,raw:rawReply}]);
 const outcome=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(outcome.processed,2);
 assert.equal(outcome.held,1);
 assert.equal(outcome.ready,false);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:71'").get().page_token,
  'review:imap_mime_no_readable_text');
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:72');
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1);
 sqlite.close();
});
test('A failed earlier held UID retry cannot discard a successful new Inbox batch',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:HOLD:123:51','missing_internaldate',0,'2026-11-20 00:00:00')").run();
 // UID 51 has been removed externally; the server answers NO to its old-UID FETCH.
 const s=server([{uid:101,raw:rawReply}]);
 const outcome=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(outcome.processed,1);
 assert.equal(outcome.ready,false,'A missing held UID is not cleared');
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:101');
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().backfill_complete,0);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 sqlite.close();
});
test('Unexpected database failure never becomes a review hold or advances the cursor',async()=>{
 const {env,sqlite}=fixture();
 const original=env.DB.prepare;
 env.DB.prepare=sql=>{
  if(sql.includes('INSERT OR IGNORE INTO acquisition_events'))throw Error('critical_db_write_failed');
  return original(sql);
 };
 const s=server([{uid:80,raw:rawReply}]);
 await assert.rejects(
  runImapInboundReconciliation(env,{connect:s.connect,now:instant}),
  /critical_db_write_failed/
 );
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM lark_mail_folder_sync_state").get().n,0);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,0);
 sqlite.close();
});


test('Oversized held emails receive bounded header-only triage but remain unresolved',async()=>{
 const {env,sqlite}=fixture();
 const now=instant;
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 const insert=sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES(?,?,0,'2026-11-20 00:00:00')");
 for(const uid of [51,52,53,54])insert.run("IMAP:HOLD:123:"+uid,"oversize:5000000");
 const s=server([
  {uid:51,raw:rawReply,reportedSize:5000000,headerReport:'From: Lark Mailer <mailer-daemon@larksuite.com>\r\nSubject: Delivery failure\r\n\r\n'},
  {uid:52,raw:rawReply,reportedSize:5000000,headerReport:'From: Club <club@example.com>\r\nSubject: Please unsubscribe\r\n\r\n'},
  {uid:53,raw:rawReply,reportedSize:5000000,headerReport:'From: Club <club@example.com>\r\nSubject: Meeting notes\r\n\r\n'},
  {uid:54,raw:rawReply,reportedSize:5000000,headerReport:'From: Club <club@example.com>\r\nSubject: Other\r\n\r\n'}
 ]);
 const result=await runImapInboundReconciliation(env,{connect:s.connect,now});
 assert.equal(result.processed,0);
 assert.equal(result.oversized_triaged,3);
 assert.equal(result.ready,false);
 assert.equal(result.pending_review,true);
 for(const [uid,cat] of [[51,'possible_bounce'],[52,'possible_optout'],[53,'other']])
  assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id=?").get('IMAP:HOLD:123:'+uid).page_token,
   'oversize:5000000:header_triaged_'+cat);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:54'").get().page_token,'oversize:5000000');
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:100');
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events").get().n,0);
 assert.equal(s.transcript.filter(x=>x.includes('HEADER.FIELDS')).length,3);
 assert.equal(s.transcript.some(x=>x.includes('BODY.PEEK[]')),false,'No attachment or full body is fetched');
 const next=server([{uid:51,raw:rawReply},{uid:52,raw:rawReply},{uid:53,raw:rawReply},{uid:54,raw:rawReply}]);
 const repeated=await runImapInboundReconciliation(env,{connect:next.connect,now});
 assert.equal(repeated.oversized_triaged,1,'Previously triaged holds must not be fetched again');
 assert.equal(repeated.ready,false);
 sqlite.close();
});
test('Oversized header failure remains unresolved and does not consume a later UID',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 const ins=sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES(?,?,0,'2026-11-20 00:00:00')");
 for(const uid of [51,52])ins.run('IMAP:HOLD:123:'+uid,'oversize:9000000');
 const s=server([
  {uid:51,raw:rawReply,headerReport:'MALFORMED HEADER\r\n',reportedSize:9000000},
  {uid:52,raw:rawReply,reportedSize:9000000}
 ]);
 const out=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(out.ready,false);
 assert.equal(out.oversized_triaged,1);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().page_token,
  'oversize:9000000:header_unavailable');
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:52'").get().page_token,
  'oversize:9000000');
 assert.equal(s.transcript.some(x=>x.includes('UID FETCH 52 ')),false);
 assert.equal(s.transcript.some(x=>x.includes('BODY.PEEK[]')),false);
 sqlite.close();
});
test('Oversized review rejects more than three UIDs and never sends',async()=>{
 const s=server([]);
 await assert.rejects(
  readLarkImapInbox({connect:s.connect,password:'fake',now:instant,
   checkpoint:{uidvalidity:'123',lastUid:100},
   oversizeReviewUids:[1,2,3,4]}),
  /imap_oversize_review_uid_invalid/
 );
 assert.equal(s.transcript.some(x=>x.includes('HEADER.FIELDS')),false);
});


test('Selective recovery fully reconciles an oversized text reply without fetching PDF',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:HOLD:123:51','oversize:5000000:header_triaged_other',0,'2026-11-20 00:00:00')").run();
 const part='("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "7BIT" 22 1 NIL NIL NIL)';
 const pdf='("APPLICATION" "PDF" ("NAME" "bill.pdf") NIL NIL "BASE64" 5000000 NIL ("ATTACHMENT" ("FILENAME" "bill.pdf")) NIL NIL)';
 const structure='('+part+pdf+' "MIXED" ("BOUNDARY" "BOUND") NIL NIL)';
 const s=server([{uid:51,raw:rawReply,reportedSize:5000000,
  bodyStructure:structure,parts:{"1":"Please unsubscribe me."}}]);
 const out=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(out.processed,0);
 assert.equal(out.oversized_recovered,1);
 assert.equal(out.oversized_unavailable,0);
 assert.equal(out.ready,true);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().page_token,'reconciled_oversize');
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().backfill_complete,1);
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1);
 assert.equal(s.transcript.filter(x=>x.includes('BODY.PEEK[1]')).length,1);
 assert.equal(s.transcript.some(x=>x.includes('BODY.PEEK[]')),false);
 assert.equal(s.transcript.some(x=>x.includes('BODY.PEEK[2]')),false,'A PDF must not be downloaded');
 assert.equal(s.transcript.some(x=>/\bSTORE\b|\bSELECT\b/.test(x)),false);
 sqlite.close();
});

test('Unsupported MIME parts do not clear an oversized hold or claim Inbox ready',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:HOLD:123:51','oversize:5000000:header_triaged_other',0,'2026-11-20 00:00:00')").run();
 const calendar='("TEXT" "CALENDAR" ("CHARSET" "UTF-8") NIL NIL "7BIT" 220 8 NIL NIL NIL)';
 const s=server([{uid:51,raw:rawReply,reportedSize:5000000,
  bodyStructure:'('+calendar+' "MIXED")',parts:{"1":"Cannot trust partial content."}}]);
 const out=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(out.oversized_recovered,0);
 assert.equal(out.oversized_unavailable,1);
 assert.equal(out.ready,false);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().page_token,
  'oversize:5000000:header_triaged_other:body_unavailable:mime_v2_attempted');
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().backfill_complete,0);
 assert.equal(s.transcript.some(x=>x.includes('BODY.PEEK[1]')),false);
 sqlite.close();
});

test('One selective oversized review never displaces the new Inbox UID batch',async()=>{
 const {env,sqlite}=fixture();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
 sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:HOLD:123:51','oversize:5000000:header_triaged_other',0,'2026-11-20 00:00:00')").run();
 const part='("TEXT" "PLAIN" NIL NIL NIL "7BIT" 22 2 NIL NIL NIL)';
 const s=server([{uid:51,raw:rawReply,bodyStructure:'('+part+' "MIXED")',parts:{"1":"Please unsubscribe me."}},
  {uid:101,raw:'From: Unknown <unrelated@example.com>\r\nSubject: General enquiry\r\nMessage-ID: <unrelated-101@example.com>\r\nContent-Type: text/plain\r\n\r\nHello.'}]);
 const out=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(out.processed,1);
 assert.equal(out.oversized_recovered,1);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,'123:101');
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().backfill_complete,1);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1,
  'Unrelated new Inbox mail must not inflate a previously held contact opt-out');
 sqlite.close();
});

test("Lark delivery notices prefer one valid HTML alternative over the empty plain notice",async()=>{
 const text="This message was bounced back.";
 const html='<p>Failed to send "Example original" to the following recipients:</p>'+
  '<p>Recipient owner@example.com</p><p>Reason Unknown error</p>'+
  '<p>Administrator diagnostic information</p><p>421 4.3.2</p>';
 const fixture=(from,alternatives)=>[`From: ${from}`,"Subject: Message was bounced back",
  'Content-Type: multipart/alternative; boundary="fixture-alt"',"",
  "--fixture-alt","Content-Type: text/plain","",text,
  ...alternatives.flatMap(part=>["--fixture-alt","Content-Type: text/html","",part]),
  "--fixture-alt--",""].join("\r\n");
 const trusted=await parseInboundMime(fixture("mailer-daemon@larksuite.com",[html]),instant.toISOString());
 assert.match(trusted.body,/Failed to send "Example original"/);
 assert.match(trusted.body,/421 4\.3\.2/);
 const foreign=await parseInboundMime(fixture("mailer-daemon@example.com",[html]),instant.toISOString());
 assert.equal(foreign.body,text);
 const ambiguous=await parseInboundMime(fixture("mailer-daemon@larksuite.com",[html,html]),instant.toISOString());
 assert.equal(ambiguous.body,text);
});

test('Inbox audit persists a digest and disposition and rejects a conflicting identity before CRM effects',async()=>{
 const {env,sqlite}=fixture();
 const found=server([{uid:51,raw:rawReply}]);
 await runImapInboundReconciliation(env,{connect:found.connect,now:instant});
 const evidence=sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:PROCESSED:123:51'").get();
 assert.equal(JSON.parse(evidence.page_token).disposition,'crm_inbound_matched');
 const snapshot=JSON.parse(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INVENTORY:INBOX'").get().page_token);
 assert.equal(snapshot.uidvalidity,'123');
 assert.deepEqual(snapshot.scope_uids,[51]);
 assert.equal(snapshot.window_since,'18-Oct-2026');
 assert.match(JSON.parse(evidence.page_token).message_id,/^imap:[0-9a-f]{64}$/);
 const another=fixture();
 another.sqlite.prepare("INSERT INTO lark_mail_folder_sync_state VALUES(?,?,1,CURRENT_TIMESTAMP)")
  .run('IMAP:PROCESSED:123:51',JSON.stringify({message_id:'imap:different'}));
 const changed=server([{uid:51,raw:rawReply}]);
 await assert.rejects(runImapInboundReconciliation(another.env,{connect:changed.connect,now:instant}),/imap_audit_identity_conflict/);
 assert.equal(another.sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events").get().n,0);
 assert.equal(another.sqlite.prepare("SELECT COUNT(*) AS n FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().n,0);
});


test("Selective recovery rejects missing date UID and incomplete MIME part, retaining the hold",async()=>{
 for(const options of [{metadataUid:"omit"},{parts:{"1":"Short"}}]){
  const {env,sqlite}=fixture();
  sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00')").run();
  sqlite.prepare("INSERT INTO lark_mail_folder_sync_state(folder_id,page_token,backfill_complete,updated_at) VALUES('IMAP:HOLD:123:51','oversize:5000000:header_triaged_other',0,'2026-11-20 00:00:00')").run();
  const part='("TEXT" "PLAIN" NIL NIL NIL "7BIT" 22 1 NIL NIL NIL)';
  const s=server([{uid:51,raw:rawReply,bodyStructure:'('+part+' "MIXED")',parts:{"1":"Please unsubscribe me."},...options}]);
  const out=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
  assert.equal(out.ready,false);
  assert.equal(out.oversized_recovered,0);
  assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().backfill_complete,0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,0);
 }
});

test("Historical native Lark notice retry requires an exact legacy delivery and durable receipt",async()=>{
 const {env,sqlite}=fixture();
 sqlite.exec("ALTER TABLE acquisition_outreach_drafts ADD COLUMN subject TEXT");
 sqlite.exec("UPDATE acquisition_outreach_drafts SET subject='Original example' WHERE id='draft'");
 sqlite.exec("INSERT INTO acquisition_outreach_deliveries VALUES('legacy','draft','p1','gameon','lark_mail','sent','legacy-provider-1','2026-11-21T20:00:00Z')");
 sqlite.exec("INSERT INTO lark_mail_folder_sync_state VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00'),('IMAP:HOLD:123:60','review:imap_delivery_notice_requires_review',0,'2026-11-20 00:00:00')");
 const body='Failed to send "Original example" to the following recipients:\r\nclub@example.com\r\nReason: User unknown\r\nAdministrator diagnostic information\r\n550 5.1.1 User unknown';
 const raw='From: mailer-daemon@larksuite.com\r\nSubject: Delivery failed\r\nContent-Type: text/plain\r\n\r\n'+body;
 const s=server([{uid:60,raw}]);
 const result=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(result.ready,true);assert.equal(result.recovered,1);assert.equal(result.bounces,1);
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:60'").get().backfill_complete,1);
 assert.equal(JSON.parse(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:PROCESSED:123:60'").get().page_token).disposition,"delivery_notice_reconciled");
 assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,1);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE event_type='bounce'").get().n,1);
 assert.equal(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:INBOX'").get().page_token,"123:100");
 sqlite.close();
});
test("Historical notice retry fails closed on missing, ambiguous, foreign or changed notice evidence and is not repeated",async()=>{
 for(const kind of ["unmatched","ambiguous","foreign","changed","rfc"]){
  const {env,sqlite}=fixture();
  sqlite.exec("ALTER TABLE acquisition_outreach_drafts ADD COLUMN subject TEXT");
  sqlite.exec("UPDATE acquisition_outreach_drafts SET subject='Original example' WHERE id='draft'");
  if(kind!=="unmatched")sqlite.exec("INSERT INTO acquisition_outreach_deliveries VALUES('legacy','draft','p1','gameon','lark_mail','sent','legacy-provider-1','2026-11-21T20:00:00Z')");
  if(kind==="ambiguous")sqlite.exec("INSERT INTO acquisition_outreach_deliveries VALUES('legacy2','draft','p1','gameon','lark_mail','sent','legacy-provider-2','2026-11-21T21:00:00Z')");
  sqlite.exec("INSERT INTO lark_mail_folder_sync_state VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00'),('IMAP:HOLD:123:60','review:imap_delivery_notice_requires_review',0,'2026-11-20 00:00:00')");
  let body='Failed to send "Original example" to the following recipients:\r\nclub@example.com\r\nReason: User unknown\r\nAdministrator diagnostic information\r\n550 5.1.1 User unknown';
  if(kind==="rfc")body+='\r\nOriginal-Message-ID: '+rfc;
  let raw='From: '+(kind==="foreign"?"mailer-daemon@evil.example":"mailer-daemon@larksuite.com")+'\r\nSubject: Delivery failed\r\nContent-Type: text/plain\r\n\r\n'+body;
  if(kind==="changed")raw=rawReply;
  const s=server([{uid:60,raw}]);const result=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
  assert.equal(result.ready,false,kind);assert.equal(result.recovered,0,kind);
  const h=sqlite.prepare("SELECT page_token,backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:60'").get();
  assert.equal(h.backfill_complete,0,kind);assert.match(h.page_token,/legacy_native_v1_attempted$/,kind);
  assert.equal(sqlite.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='p1'").get().contact_suppressed,0,kind);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM acquisition_events").get().n,0,kind);
  sqlite.exec("UPDATE lark_mail_folder_sync_state SET updated_at='2026-11-20 00:00:00' WHERE folder_id='IMAP:HOLD:123:60'");
  const again=server([{uid:60,raw}]);await runImapInboundReconciliation(env,{connect:again.connect,now:instant});
  assert.equal(again.transcript.some(x=>x.includes("UID FETCH 60 ")),false,kind);
  sqlite.close();
 }
});

test("Pre-v2 oversized hold is reconsidered once with durable processed evidence and no attachment download",async()=>{
 const {env,sqlite}=fixture();
 sqlite.exec("INSERT INTO lark_mail_folder_sync_state VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00'),('IMAP:HOLD:123:51','oversize:5000000:header_triaged_other:body_unavailable',0,'2026-11-20 00:00:00')");
 const part='("TEXT" "PLAIN" NIL NIL NIL "7BIT" 22 1 NIL NIL NIL)';
 const pdf='("APPLICATION" "PDF" ("NAME" "bill.pdf") NIL NIL "BASE64" 5000000 NIL ("ATTACHMENT" ("FILENAME" "bill.pdf")) NIL NIL)';
 const s=server([{uid:51,raw:rawReply,reportedSize:5000000,bodyStructure:'('+part+pdf+' "MIXED")',parts:{"1":"Please unsubscribe me."}}]);
 const r=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(r.oversized_recovered,1);assert.equal(r.ready,true);
 assert.equal(sqlite.prepare("SELECT backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get().backfill_complete,1);
 assert.equal(JSON.parse(sqlite.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:PROCESSED:123:51'").get().page_token).disposition,"crm_inbound_matched");
 assert.equal(s.transcript.some(x=>x.includes("BODY.PEEK[2]")||x.includes("BODY.PEEK[]")),false);
 sqlite.close();
});
test("Failed pre-v2 hold remains unresolved and is not retried again under the same parser",async()=>{
 const {env,sqlite}=fixture();
 sqlite.exec("INSERT INTO lark_mail_folder_sync_state VALUES('IMAP:INBOX','123:100',0,'2026-11-20 00:00:00'),('IMAP:HOLD:123:51','oversize:5000000:header_triaged_other:body_unavailable',0,'2026-11-20 00:00:00')");
 const part='("TEXT" "CALENDAR" NIL NIL NIL "7BIT" 220 8 NIL NIL NIL)';
 const packet={uid:51,raw:rawReply,reportedSize:5000000,bodyStructure:'('+part+' "MIXED")',parts:{"1":"Cannot trust partial content."}};
 const s=server([packet]);const r=await runImapInboundReconciliation(env,{connect:s.connect,now:instant});
 assert.equal(r.ready,false);assert.equal(r.oversized_unavailable,1);
 const hold=sqlite.prepare("SELECT * FROM lark_mail_folder_sync_state WHERE folder_id='IMAP:HOLD:123:51'").get();
 assert.equal(hold.page_token,"oversize:5000000:header_triaged_other:body_unavailable:mime_v2_attempted");
 assert.equal(hold.backfill_complete,0);
 sqlite.exec("UPDATE lark_mail_folder_sync_state SET updated_at='2026-11-20 00:00:00' WHERE folder_id='IMAP:HOLD:123:51'");
 const again=server([packet]);await runImapInboundReconciliation(env,{connect:again.connect,now:instant});
 assert.equal(again.transcript.some(x=>x.includes("UID FETCH 51 ")),false);
 sqlite.close();
});
