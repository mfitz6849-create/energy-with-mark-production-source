import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const extract=(file,marker)=>{
 const source=read(file),at=source.indexOf(marker);
 assert.ok(at>=0,"Exact SQL marker missing in "+file);
 const first=source.indexOf("`",at),last=source.indexOf("`",first+1);
 assert.ok(first>=0&&last>first,"SQL template literal missing in "+file);
 return source.slice(first,last+1);
};
const evalSQL=(template,...args)=>new Function(...args.map((_,i)=>"a"+i),"return "+template)(...args);
const db=()=>{
 const d=new DatabaseSync(":memory:");
 d.exec(`CREATE TABLE customers(id TEXT PRIMARY KEY,display_name TEXT NOT NULL,customer_type TEXT NOT NULL,updated_at TEXT);
 CREATE TABLE customer_relationship_events(id TEXT PRIMARY KEY,customer_id TEXT,actor_email TEXT,event_type TEXT,
 subject_type TEXT,subject_id TEXT,details_json TEXT,occurred_at TEXT);
 CREATE TABLE opportunities(id TEXT PRIMARY KEY,customer_id TEXT,person_id TEXT,interest TEXT,stage TEXT,next_action TEXT,next_action_at TEXT,updated_at TEXT);
 CREATE TABLE customer_contacts(customer_id TEXT,person_id TEXT,is_primary INTEGER);
 CREATE TABLE people(id TEXT PRIMARY KEY,full_name TEXT,email TEXT,phone TEXT,do_not_contact INTEGER);
 CREATE TABLE customer_properties(customer_id TEXT,property_id TEXT);
 CREATE TABLE properties(id TEXT PRIMARY KEY,property_name TEXT,address_line TEXT,suburb TEXT);
 CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,crm_person_id TEXT,contact_email TEXT,contact_suppressed INTEGER,updated_at TEXT);`);
 return d;
};
const base=(d)=>{
 const customers=[["11111111-1111-4111-8111-111111111111","Example Active"],
 ["22222222-2222-4222-8222-222222222222","Example Paused"],
 ["33333333-3333-4333-8333-333333333333","Example Closed"]];
 for(const [id,name] of customers)d.prepare("INSERT INTO customers VALUES(?,?,?,?)").run(id,name,"business","2026-11-09T00:00:00Z");
 d.prepare("INSERT INTO opportunities VALUES(?,?,?,?,?,?,?,?)").run(
 "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",customers[1][0],"person", "Solar","awaiting_owner_review","Call to review bill","2026-11-10T00:00:00Z","2026-11-09T00:00:00Z");
 const insert=(id,c,status,reason,day,stamp)=>d.prepare("INSERT INTO customer_relationship_events VALUES(?,?,?,?,?,?,?,?)")
 .run(id,c,"owner@example.invalid","customer_updated","customer",c,
 JSON.stringify({record_kind:"customer_lifecycle",status,reason,followup_day:day,agreed_day:day,
 reason_label:reason,note:"Requested a later call"}),stamp);
 insert("event-pause",customers[1][0],"follow_up_later","follow_up_later","2027-02-09","2026-11-09T00:10:00Z");
 insert("event-closed",customers[2][0],"closed","not_interested",null,"2026-11-09T00:10:00Z");
 return {customers,insert};
};
test("Exact live lifecycle SQL reads latest saved closure decision and conditional insert",()=>{
 const d=db(),{customers}=base(d);
 const latest=evalSQL(extract("functions/api/crm/customer-lifecycle.ts","const latest="));
 const before=d.prepare(latest).get(customers[1][0]);
 assert.equal(JSON.parse(before.details_json).status,"follow_up_later");
 const insert=evalSQL(extract("functions/api/crm/customer-lifecycle.ts","const insert=env.DB.prepare("));
 // A stale expected event id cannot write the new decision.
 const stale=d.prepare(insert).run("new-event", "owner@example.invalid",
  JSON.stringify({record_kind:"customer_lifecycle",status:"active",reason:"reopened"}),
  "2027-02-09T09:00:00Z",customers[1][0],"wrong-id");
 assert.equal(stale.changes,0);
 const accepted=d.prepare(insert).run("new-event","owner@example.invalid",
  JSON.stringify({record_kind:"customer_lifecycle",status:"active",reason:"reopened"}),
  "2027-02-09T09:00:00Z",customers[1][0],before.id);
 assert.equal(accepted.changes,1);
 assert.equal(d.prepare(latest).get(customers[1][0]).id,"new-event");
 d.close();
});
test("Exact Today follow-up SQL returns one saved record and linked opportunity, never a duplicate from historical events",()=>{
 const d=db(),{customers,insert}=base(d);
 const sql=evalSQL(extract("functions/api/crm/customer-followups.ts","const sql="));
 const rows=d.prepare(sql).all(501,0);
 assert.equal(rows.length,2);
 const paused=rows.find(x=>x.customer_id===customers[1][0]);
 assert.equal(paused.opportunity_ids,"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
 assert.equal(JSON.parse(paused.details_json).followup_day,"2027-02-09");
 insert("old-pause",customers[1][0],"follow_up_later","follow_up_later","2027-03-09","2026-11-01T00:00:00Z");
 const after=d.prepare(sql).all(501,0);
 assert.equal(after.length,2,"One latest decision per customer, not a reminder per event");
 assert.equal(after.find(x=>x.customer_id===customers[1][0]).id,paused.id);
 d.close();
});
test("Exact Customers directory SQL hides paused customer before due, resurfaces after due and retains closed search",()=>{
 const d=db(),{customers}=base(d);
 const source=read("functions/api/crm/customers-directory.ts");
 const template=extract("functions/api/crm/customers-directory.ts","const sql=");
 const statusExpr="COALESCE(json_extract(lifecycle.details_json,'$.status'),'active')";
 const dayExpr="json_extract(lifecycle.details_json,'$.followup_day')";
 const exec=(today,statusFilter,q="")=>{
  const sql=evalSQL(template,statusExpr,dayExpr,today,statusFilter); // names adjusted below
  return sql;
 };
 const compiled=new Function("statusExpr","dayExpr","today","statusFilter","return "+template);
 const find=(today,mode,q="")=>{
  const filter=q||mode==="all"?"1=1":mode==="priority"?
   `(${statusExpr}='active' OR (${statusExpr}='follow_up_later' AND ${dayExpr}<='${today}'))`:
   mode==="closed"?`${statusExpr} IN ('closed','do_not_contact')`:`${statusExpr}='active'`;
  const sql=compiled(statusExpr,dayExpr,today,filter);
  return d.prepare(sql).all(q, ...Array(9).fill("%"+q+"%"),50);
 };
 assert.deepEqual(find("2027-02-01","priority").map(r=>r.id),[customers[0][0]]);
 assert.deepEqual(new Set(find("2027-02-10","priority").map(r=>r.id)),new Set([customers[0][0],customers[1][0]]));
 assert.deepEqual(find("2027-02-01","closed").map(r=>r.id),[customers[2][0]]);
 assert.deepEqual(find("2027-02-01","priority","Example Closed").map(r=>r.id),[customers[2][0]]);
 d.close();
});
