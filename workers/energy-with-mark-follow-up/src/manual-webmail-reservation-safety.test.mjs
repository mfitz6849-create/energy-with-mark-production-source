import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MANUAL_WEBMAIL_RESERVATION_SQL} from './manual-webmail-outreach.js';

const hash='f'.repeat(64);
function makeDatabase(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE acquisition_prospects (
  id TEXT PRIMARY KEY,contact_email TEXT,contact_suppressed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'qualified');
 CREATE TABLE acquisition_campaigns (
  id TEXT PRIMARY KEY,status TEXT NOT NULL DEFAULT 'active',channel TEXT NOT NULL DEFAULT 'email');
 CREATE TABLE acquisition_outreach_drafts (
  id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,body_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'review_ready');
 CREATE TABLE people (id TEXT PRIMARY KEY,email TEXT,do_not_contact INTEGER DEFAULT 0);
 CREATE TABLE acquisition_outreach_deliveries (
  id TEXT PRIMARY KEY,draft_id TEXT UNIQUE,prospect_id TEXT,campaign_id TEXT,
  provider TEXT,status TEXT,error_code TEXT,idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
 db.prepare("INSERT INTO acquisition_campaigns(id) VALUES ('general')").run();
 db.prepare("INSERT INTO acquisition_prospects(id,contact_email) VALUES (?,?)").run('p1','a@example.com');
 db.prepare("INSERT INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,body_sha256) VALUES (?,?,?,?)")
   .run('a','p1','general',hash);
 return db;
}
function reserve(db,{draft='a',prospect='p1',email='a@example.com',claim='manual-a'}={}){
 return db.prepare(MANUAL_WEBMAIL_RESERVATION_SQL).run(
  claim,draft,prospect,'general','lark_mail','manual_webmail_reserved','acq-draft:'+draft,
  '1970-01-01T00:00:00Z',20,'manual_webmail_reserved','general','1970-01-01T00:00:00Z',20,
  email,prospect,email,draft,hash,'general',email);
}
test('manual reservation succeeds once with current eligible and unsuppressed evidence',()=>{
 const db=makeDatabase();
 assert.equal(reserve(db,{}).changes,1);
 assert.equal(reserve(db,{}).changes,0);
 db.close();
});
test('manual reservation denies changed suppression and do-not-contact',()=>{
 const db=makeDatabase();
 db.prepare('UPDATE acquisition_prospects SET contact_suppressed=1 WHERE id=?').run('p1');
 assert.equal(reserve(db,{}).changes,0);
 db.prepare('UPDATE acquisition_prospects SET contact_suppressed=0 WHERE id=?').run('p1');
 db.prepare("INSERT INTO people(id,email,do_not_contact) VALUES('person1','a@example.com',1)").run();
 assert.equal(reserve(db,{}).changes,0);
 db.close();
});
test('manual reservation denies changed draft hash, draft state and campaign state',()=>{
 const db=makeDatabase();
 db.prepare("UPDATE acquisition_outreach_drafts SET body_sha256=? WHERE id='a'").run('a'.repeat(64));
 assert.equal(reserve(db,{}).changes,0);
 db.prepare("UPDATE acquisition_outreach_drafts SET body_sha256=?,status='held' WHERE id='a'").run(hash);
 assert.equal(reserve(db,{}).changes,0);
 db.prepare("UPDATE acquisition_outreach_drafts SET status='review_ready' WHERE id='a'").run();
 db.prepare("UPDATE acquisition_campaigns SET status='paused' WHERE id='general'").run();
 assert.equal(reserve(db,{}).changes,0);
 db.close();
});
test('manual reservation blocks previously sending or uncertain recipient',()=>{
 const db=makeDatabase();
 db.prepare("INSERT INTO acquisition_prospects(id,contact_email) VALUES (?,?)").run('p2','a@example.com');
 db.prepare("INSERT INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,body_sha256) VALUES (?,?,?,?)")
  .run('b','p2','general',hash);
 assert.equal(reserve(db,{}).changes,1);
 assert.equal(reserve(db,{draft:'b',prospect:'p2',claim:'manual-b'}).changes,0);
 db.prepare("UPDATE acquisition_outreach_deliveries SET status='uncertain' WHERE draft_id='a'").run();
 assert.equal(reserve(db,{draft:'b',prospect:'p2',claim:'manual-b'}).changes,0);
 db.close();
});
