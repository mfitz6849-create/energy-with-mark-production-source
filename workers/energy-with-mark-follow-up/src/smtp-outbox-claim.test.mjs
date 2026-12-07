import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./acquisition-outreach.js',import.meta.url),'utf8');
const claimSource=/const claim=await env\.DB\.prepare\(`(INSERT OR IGNORE INTO acquisition_outreach_deliveries[\s\S]*?)`\)\s*\.bind/.exec(source);
assert.ok(claimSource,'The automatic sender must retain its atomic D1 reservation SQL');
const sql=claimSource[1];
const hash='a'.repeat(64);

function database(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE acquisition_prospects (
  id TEXT PRIMARY KEY, contact_email TEXT,
  contact_suppressed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'qualified'
 );
 CREATE TABLE acquisition_campaigns (
  id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'active', channel TEXT NOT NULL DEFAULT 'email'
 );
 CREATE TABLE acquisition_outreach_drafts (
  id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,
  body_sha256 TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'review_ready'
 );
 CREATE TABLE people (
  id TEXT PRIMARY KEY,email TEXT,do_not_contact INTEGER NOT NULL DEFAULT 0
 );
 CREATE TABLE acquisition_outreach_deliveries (
  id TEXT PRIMARY KEY,draft_id TEXT UNIQUE,prospect_id TEXT,campaign_id TEXT,
  provider TEXT,status TEXT,idempotency_key TEXT UNIQUE,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
 );
 CREATE INDEX delivery_by_contact ON acquisition_outreach_deliveries(prospect_id,status);`);
 return db;
}
function addContact(db,id,email){
 db.prepare('INSERT INTO acquisition_prospects (id,contact_email) VALUES (?,?)').run(id,email);
}
function attempt(db,{draft,prospect,recipient='same@example.com',campaign='general',cap=20,perCampaign=20,followUp=null}){
 db.prepare('INSERT OR IGNORE INTO acquisition_campaigns(id) VALUES (?)').run(campaign);
 db.prepare('INSERT OR IGNORE INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,body_sha256) VALUES (?,?,?,?)')
  .run(draft,prospect,campaign,hash);
 return db.prepare(sql).run('delivery-'+draft,draft,prospect,campaign,'lark_mail',
  'acq-draft:'+draft,'1970-01-01T00:00:00Z',cap,campaign,'1970-01-01T00:00:00Z',
  perCampaign,recipient,followUp,prospect,recipient,draft,hash,campaign,recipient);
}
test('automatic sender blocks concurrent or uncertain recipient claims',()=>{
 const db=database();
 addContact(db,'p1','same@example.com');
 addContact(db,'p2','same@example.com');
 assert.equal(attempt(db,{draft:'a',prospect:'p1'}).changes,1);
 assert.equal(attempt(db,{draft:'b',prospect:'p2'}).changes,0);
 db.prepare("UPDATE acquisition_outreach_deliveries SET status='uncertain' WHERE draft_id='a'").run();
 assert.equal(attempt(db,{draft:'c',prospect:'p2'}).changes,0);
 db.close();
});
test('automatic sender enforces shared daily cap within INSERT',()=>{
 const db=database();
 addContact(db,'p1','a@example.com');addContact(db,'p2','b@example.com');
 assert.equal(attempt(db,{draft:'a',prospect:'p1',recipient:'a@example.com',cap:1}).changes,1);
 assert.equal(attempt(db,{draft:'b',prospect:'p2',recipient:'b@example.com',cap:1}).changes,0);
 db.close();
});
test('a new first contact never resends after provider acceptance',()=>{
 const db=database();
 addContact(db,'p1','same@example.com');addContact(db,'p2','same@example.com');
 assert.equal(attempt(db,{draft:'a',prospect:'p1'}).changes,1);
 db.prepare("UPDATE acquisition_outreach_deliveries SET status='sent' WHERE draft_id='a'").run();
 assert.equal(attempt(db,{draft:'b',prospect:'p2'}).changes,0);
 db.close();
});
test('suppression and person-level do-not-contact changed after candidate selection block claim',()=>{
 const db=database();
 addContact(db,'p1','a@example.com');addContact(db,'p2','b@example.com');
 db.prepare('UPDATE acquisition_prospects SET contact_suppressed=1 WHERE id=?').run('p1');
 assert.equal(attempt(db,{draft:'a',prospect:'p1',recipient:'a@example.com'}).changes,0);
 db.prepare("INSERT INTO people(id,email,do_not_contact) VALUES ('person2','b@example.com',1)").run();
 assert.equal(attempt(db,{draft:'b',prospect:'p2',recipient:'b@example.com'}).changes,0);
 db.close();
});
test('changed approved body, held draft and paused campaign block claim',()=>{
 const db=database();
 addContact(db,'p1','a@example.com');
 db.prepare("INSERT INTO acquisition_campaigns(id) VALUES ('general')").run();
 db.prepare('INSERT INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,body_sha256) VALUES (?,?,?,?)')
  .run('a','p1','general','b'.repeat(64));
 assert.equal(attempt(db,{draft:'a',prospect:'p1',recipient:'a@example.com'}).changes,0);
 db.prepare('UPDATE acquisition_outreach_drafts SET body_sha256=? ,status=? WHERE id=?')
  .run(hash,'held','a');
 assert.equal(attempt(db,{draft:'a',prospect:'p1',recipient:'a@example.com'}).changes,0);
 db.prepare("UPDATE acquisition_outreach_drafts SET status='review_ready' WHERE id='a'").run();
 db.prepare("UPDATE acquisition_campaigns SET status='paused' WHERE id='general'").run();
 assert.equal(attempt(db,{draft:'a',prospect:'p1',recipient:'a@example.com'}).changes,0);
 db.close();
});
test('manual webmail claim has the same last-moment safety checks',()=>{
 const fallback=readFileSync(new URL('./manual-webmail-outreach.js',import.meta.url),'utf8');
 assert.match(fallback,/lower\(other\.contact_email\)=\?/);
 assert.match(fallback,/earlier\.status IN \('sending','uncertain','sent'\)/);
 assert.match(fallback,/current_contact\.contact_suppressed=0/);
 assert.match(fallback,/current_draft\.body_sha256=\?/);
 assert.match(fallback,/current_campaign\.status='active'/);
 assert.match(fallback,/current_person\.do_not_contact=1/);
});
