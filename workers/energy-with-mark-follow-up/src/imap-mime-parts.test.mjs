import test from "node:test";
import assert from "node:assert/strict";
import {planSelectedMimeParts,composeSelectedMime} from "./imap-mime-parts.mjs";
import {parseInboundMime} from "./imap-inbound-mime.mjs";

const plain='("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "7BIT" 34 2 NIL NIL NIL)';
const html='("TEXT" "HTML" ("CHARSET" "UTF-8") NIL NIL "7BIT" 24 1 NIL NIL NIL)';
const attachment='("APPLICATION" "PDF" ("NAME" "bill.pdf") NIL NIL "BASE64" 5000000 NIL ("ATTACHMENT" ("FILENAME" "bill.pdf")) NIL NIL)';
const uid=51;
const response=inner=>'* 2 FETCH (UID 51 BODYSTRUCTURE '+inner+')';
test('Large PDF is skipped; the complete small text part alone is fetched',async()=>{
 const parts=planSelectedMimeParts(response('('+plain+attachment+' "MIXED" ("BOUNDARY" "X") NIL NIL)'),uid);
 assert.deepEqual(parts,[{section:"1",type:"text/plain",encoding:"7BIT",charset:"UTF-8",size:34}]);
 const raw=composeSelectedMime({uid,uidvalidity:"123",headers:{
  from:'Club <club@example.com>',subject:'Please remove me'
 },parts:parts.map(x=>({...x,body:'Please unsubscribe me.'}))});
 assert.ok(!raw.includes('bill.pdf'));
 const message=await parseInboundMime(raw,'2026-11-22T00:00:00Z');
 assert.equal(message.head_from.mail_address,'club@example.com');
 assert.equal(message.body,'Please unsubscribe me.');
 assert.match(message.message_id,/^imap:[0-9a-f]{64}$/);
});
test('Nested alternative and mixed use exact RFC IMAP part numbering',()=>{
 const alternative='('+plain+html+' "ALTERNATIVE" ("BOUNDARY" "ALT") NIL NIL)';
 const mixed='('+alternative+attachment+' "MIXED" ("BOUNDARY" "OUT") NIL NIL)';
 const parts=planSelectedMimeParts(response(mixed),uid);
 assert.deepEqual(parts.map(x=>x.section),['1.1','1.2']);
 assert.deepEqual(parts.map(x=>x.type),['text/plain','text/html']);
});
test('Multipart/report can read delivery-status but never attached original content',()=>{
 const status='("MESSAGE" "DELIVERY-STATUS" NIL NIL NIL "7BIT" 110 NIL NIL NIL)';
 const original='("MESSAGE" "RFC822" NIL NIL NIL "7BIT" 1000000 NIL '+plain+' 50 NIL ("ATTACHMENT" ("FILENAME" "original.eml")) NIL NIL)';
 const structure='('+plain+status+original+' "REPORT" ("REPORT-TYPE" "delivery-status") NIL NIL)';
 const parts=planSelectedMimeParts(response(structure),uid);
 assert.deepEqual(parts.map(x=>x.section),['1','2']);
 assert.deepEqual(parts.map(x=>x.type),['text/plain','message/delivery-status']);
});
test('Unlabelled embedded original RFC822 must fail closed rather than silently skip',()=>{
 const original='("MESSAGE" "RFC822" NIL NIL NIL "7BIT" 1100 NIL '+plain+' 50 NIL NIL NIL NIL)';
 assert.throws(()=>planSelectedMimeParts(response('('+plain+original+' "MIXED")'),uid),
  /imap_structure_inline_rfc822_unsupported/);
});
test('Unknown visible text and oversize text sections cannot become complete',()=>{
 const calendar='("TEXT" "CALENDAR" ("CHARSET" "UTF-8") NIL NIL "7BIT" 100 3 NIL NIL NIL)';
 assert.throws(()=>planSelectedMimeParts(response('('+plain+calendar+' "MIXED")'),uid),
  /imap_structure_unknown_visible_part/);
 const huge='("TEXT" "PLAIN" NIL NIL NIL "7BIT" 70000 700 NIL NIL NIL)';
 assert.throws(()=>planSelectedMimeParts(response('('+huge+attachment+' "MIXED")'),uid),
  /imap_structure_text_too_large/);
});
test('Invalid or mismatched UID, truncated and ambiguous structure are rejected',()=>{
 const v=response(plain);
 assert.throws(()=>planSelectedMimeParts(v,52),/imap_structure_uid_mismatch/);
 assert.throws(()=>planSelectedMimeParts('* 2 FETCH (BODYSTRUCTURE '+plain+')',51),/imap_structure_uid_mismatch/);
 assert.throws(()=>planSelectedMimeParts(response('('+plain+' "MIXED"'),51),/imap_structure_incomplete/);
 assert.throws(()=>planSelectedMimeParts(v+' unrelated-data',51),/imap_structure_uid_mismatch/);
});
test('Reconstructed headers and MIME parts cannot inject boundaries or headers',()=>{
 const parts=planSelectedMimeParts(response('('+plain+attachment+' "MIXED")'),uid);
 const build=(headers,body)=>composeSelectedMime({uid,uidvalidity:'123',
   headers,parts:parts.map(p=>({...p,body}))});
 assert.throws(()=>build({from:'Club <club@example.com>\r\nBCC: victim@example.org'},'hello'),
  /imap_reconstruction_bad_header/);
 assert.throws(()=>build({from:'Club <club@example.com>'},'hello\r\n--ewm-selected-mime-123-51'),
  /imap_reconstruction_part_unsafe/);
 assert.equal(build({from:'Club <club@example.com>'},'A reply').includes('X-EWM-Source-UID: 123:51'),true);
});


test("BODYSTRUCTURE accepts reversed legal attribute order but requires exact UID and complete tree",()=>{
 const reversed='* 2 FETCH (BODYSTRUCTURE '+plain+' UID 51)';
 assert.deepEqual(planSelectedMimeParts(reversed,uid),planSelectedMimeParts(response(plain),uid));
 assert.throws(()=>planSelectedMimeParts(reversed,52),/imap_structure_uid_mismatch/);
 assert.throws(()=>planSelectedMimeParts('* 2 FETCH (BODYSTRUCTURE '+plain+' UID 51 UID 51)',uid));
});
