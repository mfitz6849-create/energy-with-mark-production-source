import test from 'node:test';
import assert from 'node:assert/strict';
import {marketingReplyIntent,processAcquisitionInboxMessage} from '../src/acquisition-inbox.js';
test('recognises unsubscribe and ordinary replies',()=>{
 assert.equal(marketingReplyIntent('unsubscribe'),'unsubscribed');
 assert.equal(marketingReplyIntent('Please unsubscribe me'),'unsubscribed');
 assert.equal(marketingReplyIntent('Hello\nOn Tue wrote:\nunsubscribe'),'reply_received');
});
test('reply lookup is indexable and avoids grouping the whole prospect table',async()=>{
 let query='';
 const db={prepare(q){if(!query)query=q;return{bind(){return{all:async()=>({results:[]})}}}}};
 await processAcquisitionInboxMessage({DB:db},{message_id:'x',head_from:{mail_address:'hi@example.org'}},'2026-11-02T00:00:00Z','hello');
 assert.match(query,/WHERE lower\(p\.contact_email\)=\?/);
 assert.match(query,/SELECT MAX\(d\.sent_at\)/);
 assert.doesNotMatch(query,/GROUP BY/i);
});
test('ordinary mail without verified campaign send is not counted as a reply',async()=>{
 const db={prepare(){return{bind(){return{all:async()=>({results:[{id:'p',crm_person_id:null,latest_sent_at:null}]})}}}}};
 assert.equal((await processAcquisitionInboxMessage({DB:db},{message_id:'x',head_from:{mail_address:'hi@example.org'}},'2026-11-02T00:00:00Z','hello')).new_events,0);
});
test('after a verified campaign send a reply is logged and followup held',async()=>{
 const queries=[];const db={prepare(q){return{bind(){queries.push(q);return{all:async()=>({results:[{id:'p',crm_person_id:null,latest_sent_at:'2026-11-01T23:00:00Z'}]}),run:async()=>({meta:{changes:1}})}}}}};
 assert.equal((await processAcquisitionInboxMessage({DB:db},{message_id:'x',head_from:{mail_address:'hi@example.org'}},'2026-11-02T00:00:00Z','yes please')).new_events,1);
 assert.ok(queries.some(q=>q.includes('follow_up_number>0')));
});
test('unsubscribe is recorded and contact suppressed without a prior send',async()=>{
 const queries=[];const db={prepare(q){return{bind(){queries.push(q);return{all:async()=>({results:[{id:'p',crm_person_id:null,latest_sent_at:null}]}),run:async()=>({meta:{changes:1}})}}}}};
 await processAcquisitionInboxMessage({DB:db},{message_id:'x',head_from:{mail_address:'hi@example.org'}},'2026-11-02T00:00:00Z','unsubscribe');
 assert.ok(queries.some(q=>q.includes('contact_suppressed=1')));
});
