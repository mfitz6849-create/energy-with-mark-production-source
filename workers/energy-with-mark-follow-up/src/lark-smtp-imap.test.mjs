import test from 'node:test';
import assert from 'node:assert/strict';
import {submitLarkSmtp,inspectLarkImapRecipient,verifyLarkSmtpAuthentication} from './lark-smtp-imap.mjs';
const enc=new TextEncoder();
function simulatedServer(kind,{prior=false,failAt='',folders=['INBOX','Sent']}={}){
 const transcript=[];
 let controller,closeCalled=false;
 const push=text=>controller.enqueue(enc.encode(text));
 const readable=new ReadableStream({start(c){controller=c;push(kind==='smtp'?'220 smtp.larksuite.com ESMTP\r\n':'* OK Lark IMAP ready\r\n');}});
 const writable=new WritableStream({write(chunk){
  const data=new TextDecoder().decode(chunk);transcript.push(data);
  if(kind==='smtp'){
   if(data.startsWith('EHLO '))push('250-lark\r\n250-AUTH LOGIN PLAIN\r\n250 SIZE 10485760\r\n');
   else if(data.startsWith('AUTH PLAIN '))push('235 Auth succeeded\r\n');
   else if(data.startsWith('MAIL FROM:'))push('250 OK\r\n');
   else if(data.startsWith('RCPT TO:'))push('250 OK\r\n');
   else if(data==='DATA\r\n')push('354 Continue\r\n');
   else if(data.endsWith('\r\n.\r\n')){if(failAt==='data')throw Error('broken');push('250 queued\r\n');}
   else if(data.startsWith('QUIT'))push('221 bye\r\n');
  } else {
   const m=/^(ewm\d{3})\s+(.+)\r\n$/s.exec(data);
   if(!m)throw Error('bad command');const [_,tag,cmd]=m;
   if(cmd.startsWith('LIST ')){
    for(const f of folders)push('* LIST ('+(f==='Sent'?'\\Sent':'')+') "/" "'+f+'"\r\n');
    push(tag+' OK LIST done\r\n');
   }else if(cmd.startsWith('UID SEARCH ')){
    push(prior?'* SEARCH 123\r\n':'* SEARCH\r\n');push(tag+' OK SEARCH done\r\n');
   }else push(tag+' OK done\r\n');
  }
 }});
 const socket={opened:Promise.resolve({}),readable,writable,close:async()=>{if(!closeCalled){closeCalled=true;controller.close();}}};
 return {connect:()=>socket,transcript};
}
const credentials={email:'mark@energywithmark.com.au',password:'test-app-password',to:'prospect@example.com'};
test('SMTP sends after TLS, auth and RCPT and confirms 250; dot-stuffs safely',async()=>{
 const server=simulatedServer('smtp');
 const x=await submitLarkSmtp({...credentials,connect:server.connect,mime:'From: mark@energywithmark.com.au\r\nTo: prospect@example.com\r\n\r\nHello\r\n.hidden'});
 assert.equal(x.accepted,true);
 assert.equal(server.transcript.some(v=>v.includes('\r\n..hidden\r\n.\r\n')),true);
 assert.equal(server.transcript.filter(v=>v==='DATA\r\n').length,1);
});
test('SMTP treats response loss after DATA as uncertain',async()=>{
 const server=simulatedServer('smtp',{failAt:'data'});
 await assert.rejects(()=>submitLarkSmtp({...credentials,connect:server.connect,mime:'From: x\r\n\r\nx'}),e=>e.submissionMayHaveOccurred===true);
});
test('IMAP checks all selectable folders without changing Seen state',async()=>{
 const server=simulatedServer('imap');
 const x=await inspectLarkImapRecipient({...credentials,connect:server.connect});
 assert.equal(x.safe,true);assert.equal(x.foldersChecked,2);
 assert.equal(server.transcript.filter(v=>v.includes('EXAMINE')).length,2);
 assert.equal(server.transcript.some(v=>v.includes('STORE ')),false);
});
test('IMAP holds any prior correspondence',async()=>{
 const server=simulatedServer('imap',{prior:true});
 const x=await inspectLarkImapRecipient({...credentials,connect:server.connect});
 assert.equal(x.priorCorrespondence,true);assert.equal(x.safe,false);
});
test('IMAP fails closed without Sent folder',async()=>{
 const server=simulatedServer('imap',{folders:['INBOX']});
 await assert.rejects(()=>inspectLarkImapRecipient({...credentials,connect:server.connect}),/imap_mailbox_inventory_incomplete/);
});

test('SMTP TLS authentication-only probe never enters a send transaction',async()=>{
 const server=simulatedServer('smtp');
 const verified=await verifyLarkSmtpAuthentication({
  connect:server.connect,email:'mark@energywithmark.com.au',password:'dummy-secret'
 });
 assert.equal(verified.authenticated,true);
 assert.equal(server.transcript.some(x=>x.startsWith('AUTH PLAIN')),true);
 assert.equal(server.transcript.some(x=>/MAIL FROM:|RCPT TO:|^DATA\\r\\n|\\r\\n\\.\\r\\n/.test(x)),false);
 assert.equal(server.transcript.some(x=>x.startsWith('QUIT')),true);
});
