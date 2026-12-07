import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

const sql=String.raw`SELECT p.id, p.crm_person_id,
 (SELECT MAX(d.sent_at) FROM acquisition_outreach_deliveries d
  WHERE d.prospect_id=p.id AND d.status='sent' AND d.sent_at IS NOT NULL) AS latest_sent_at
 FROM acquisition_prospects p
 WHERE lower(p.contact_email)=? LIMIT 10`;
test("migration 0029 changes real SQLite plans without modifying prospect or delivery records",t=>{
 const db=new DatabaseSync(":memory:");
 t.after(()=>db.close());
 db.exec("CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,crm_person_id TEXT,contact_email TEXT)");
 db.exec("CREATE TABLE acquisition_outreach_deliveries(id TEXT PRIMARY KEY,prospect_id TEXT,status TEXT,sent_at TEXT)");
 const addProspect=db.prepare("INSERT INTO acquisition_prospects(id,crm_person_id,contact_email) VALUES (?,NULL,?)");
 for(let i=0;i<1000;i++)addProspect.run("p"+i,"business"+i+"@example.invalid");
 db.prepare("INSERT INTO acquisition_prospects(id,crm_person_id,contact_email) VALUES (?,?,?)")
  .run("matched-prospect","matched-person","MAIL@EXAMPLE.INVALID");
 db.prepare("INSERT INTO acquisition_outreach_deliveries(id,prospect_id,status,sent_at) VALUES (?,?,?,?)")
  .run("sent-1","matched-prospect","sent","2026-11-02T01:00:00Z");
 db.prepare("INSERT INTO acquisition_outreach_deliveries(id,prospect_id,status,sent_at) VALUES (?,?,?,?)")
  .run("held-2","matched-prospect","held","2026-11-05T01:00:00Z");
 const before=db.prepare(sql).all("mail@example.invalid").map(row=>({...row}));
 assert.deepEqual(before,[{id:"matched-prospect",crm_person_id:"matched-person",latest_sent_at:"2026-11-02T01:00:00Z"}]);
 const plansBefore=db.prepare("EXPLAIN QUERY PLAN "+sql).all("mail@example.invalid").map(r=>r.detail).join("\n");
 assert.match(plansBefore,/SCAN p\b/);
 // The Worker code is deliberately released after these indexes are verified in Production.
 const migration=readFileSync(new URL("../../../migrations/0029_acquisition_inbox_reply_indexes.sql",import.meta.url),"utf8");
 db.exec(migration);
 const after=db.prepare(sql).all("mail@example.invalid").map(row=>({...row}));
 assert.deepEqual(after,before);
 const plan=db.prepare("EXPLAIN QUERY PLAN "+sql).all("mail@example.invalid").map(r=>r.detail).join("\n");
 assert.match(plan,/acquisition_prospects_contact_email_lower_idx/);
 assert.match(plan,/acquisition_outreach_sent_prospect_idx/);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM acquisition_prospects").get().n,1001);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM acquisition_outreach_deliveries").get().n,2);
 db.exec(migration); // index-only migration is additive and idempotent
 assert.deepEqual(db.prepare(sql).all("mail@example.invalid").map(row=>({...row})),before);
});
