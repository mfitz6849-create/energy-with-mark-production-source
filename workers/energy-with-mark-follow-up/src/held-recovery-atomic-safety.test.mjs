import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

const code=readFileSync(new URL('./acquisition-outreach.js',import.meta.url),'utf8');
const found=/env\.DB\.prepare\(`(UPDATE acquisition_outreach_deliveries SET status='sending',[\s\S]*?)`\)\s*\.bind\(row\.id,since/.exec(code);
assert.ok(found,'Recovery must retain atomic protected UPDATE');
const sql=found[1],hash='d'.repeat(64);
function db(){
 const d=new DatabaseSync(':memory:');
 d.exec(`CREATE TABLE acquisition_prospects(
  id TEXT PRIMARY KEY, contact_email TEXT,contact_suppressed INTEGER DEFAULT 0,status TEXT DEFAULT 'qualified');
 CREATE TABLE acquisition_campaigns(id TEXT PRIMARY KEY,status TEXT DEFAULT 'active',channel TEXT DEFAULT 'email');
 CREATE TABLE acquisition_outreach_drafts(id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,body_sha256 TEXT,status TEXT);
 CREATE TABLE people(id TEXT PRIMARY KEY,email TEXT,do_not_contact INTEGER DEFAULT 0);
 CREATE TABLE acquisition_outreach_deliveries (
  id TEXT PRIMARY KEY,draft_id TEXT,prospect_id TEXT,campaign_id TEXT,
  status TEXT,error_code TEXT,provider_draft_id TEXT,provider_message_id TEXT,sent_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
 d.prepare("INSERT INTO acquisition_prospects(id,contact_email) VALUES ('p1','club@example.com')").run();
 d.prepare("INSERT INTO acquisition_campaigns(id) VALUES ('gameon')").run();
 d.prepare("INSERT INTO acquisition_outreach_drafts VALUES('draft','p1','gameon',?,'held')").run(hash);
 d.prepare("INSERT INTO acquisition_outreach_deliveries(id,draft_id,prospect_id,campaign_id,status,error_code) VALUES('x1','draft','p1','gameon','held','eligibility_changed')").run();
 return d;
}
function resume(d,{cap=20,campaignCap=20}={}){
 return d.prepare(sql).run('draft','1970-01-01T00:00:00Z',cap,
 'gameon','1970-01-01T00:00:00Z',campaignCap,
 'club@example.com','p1','club@example.com','draft',hash,'gameon','club@example.com');
}
test('previous hold recovers exactly once when all live checks are still satisfied',()=>{
 const d=db();
 assert.equal(resume(d).changes,1);
 assert.equal(resume(d).changes,0);
 d.close();
});
test('last-moment opt-out blocks recovery without altering original held receipt',()=>{
 const d=db();
 d.prepare("UPDATE acquisition_prospects SET contact_suppressed=1 WHERE id='p1'").run();
 assert.equal(resume(d).changes,0);
 assert.equal(d.prepare("SELECT status FROM acquisition_outreach_deliveries WHERE id='x1'").get().status,'held');
 d.prepare("UPDATE acquisition_prospects SET contact_suppressed=0 WHERE id='p1'").run();
 d.prepare("INSERT INTO people VALUES('person1','club@example.com',1)").run();
 assert.equal(resume(d).changes,0);
 d.close();
});
test('changed draft, paused campaign and prior send all fail closed',()=>{
 const d=db();
 d.prepare("UPDATE acquisition_outreach_drafts SET body_sha256=? WHERE id='draft'").run('e'.repeat(64));
 assert.equal(resume(d).changes,0);
 d.prepare("UPDATE acquisition_outreach_drafts SET body_sha256=? WHERE id='draft'").run(hash);
 d.prepare("UPDATE acquisition_campaigns SET status='paused' WHERE id='gameon'").run();
 assert.equal(resume(d).changes,0);
 d.prepare("UPDATE acquisition_campaigns SET status='active' WHERE id='gameon'").run();
 d.prepare("INSERT INTO acquisition_outreach_deliveries(id,draft_id,prospect_id,campaign_id,status) VALUES('old','prior','p1','gameon','sent')").run();
 assert.equal(resume(d).changes,0);
 d.close();
});
test('daily cap and previous provider operations block recovery',()=>{
 const d=db();
 d.prepare("INSERT INTO acquisition_prospects(id,contact_email) VALUES ('p2','other@example.com')").run();
 d.prepare("INSERT INTO acquisition_outreach_deliveries(id,draft_id,prospect_id,campaign_id,status) VALUES('other','different','p2','gameon','sent')").run();
 assert.equal(resume(d,{cap:1,campaignCap:1}).changes,0);
 d.prepare("DELETE FROM acquisition_outreach_deliveries WHERE id='other'").run();
 d.prepare("UPDATE acquisition_outreach_deliveries SET provider_draft_id='already_created' WHERE id='x1'").run();
 assert.equal(resume(d).changes,0);
 d.close();
});
