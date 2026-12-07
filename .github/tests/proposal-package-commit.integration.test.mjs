import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { commitProposalPackage, proposalPackageCommittedPairMatches } from "../../functions/proposal-package-commit.mjs";

const enquiryId="a113f280-b8d9-4a5b-b6c4-ed9408098f3e";
const opportunityId="fixture-opportunity";
const projectId="OS-PRIVATE-FICTIONAL";
const version="v1";
const pdf=Buffer.from("%PDF-1.4\n% Only in-memory fictional proposal data\n%%EOF\n");
const sha256=createHash("sha256").update(pdf).digest("hex");
const doc1="52cb0ea7-2b9e-4dbe-ae19-39c8123a1729",doc2="80a858d1-928b-4382-8d19-c0d853feac53";
const event1="11fdbf6c-f157-4ea1-91aa-73b901ed174d",event2="51ff6d0e-254b-4ac8-b09f-168be56632fe";
function testEvent(documentId=doc1,whichEvent=event1) {
  return { id:whichEvent,details_json:JSON.stringify({workflow:"proposal_lifecycle/v1",action:"ready_to_send",
    enquiry_id:enquiryId,proposal_document_id:documentId,opensolar_project_id:projectId,
    proposal_version:version,pdf_sha256:sha256,customer_message_sent:false,owner_authorized_delivery:true}) };
}
const expected={documentId:doc1,auditId:event1,enquiryId,opensolarProjectId:projectId,proposalVersion:version,sha256,byteSize:pdf.length};
test("pair verification requires exact bytes metadata and independently matching owner approval",()=>{
  const row={id:doc1,sha256,byte_size:pdf.length},audit=testEvent();
  assert.equal(proposalPackageCommittedPairMatches(row,audit,expected),true);
  for(const [changed,changedAudit,changedExpected] of [
    [null,audit,expected],[row,null,expected],
    [{...row,id:doc2},audit,expected],
    [{...row,sha256:"0".repeat(64)},audit,expected],
    [{...row,byte_size:pdf.length+1},audit,expected],
    [row,{...audit,id:event2},expected],
    [row,{...audit,details_json:"not-json"},expected],
    [row,{...audit,details_json:JSON.stringify({...JSON.parse(audit.details_json),customer_message_sent:true})},expected],
    [row,{...audit,details_json:JSON.stringify({...JSON.parse(audit.details_json),owner_authorized_delivery:false})},expected],
    [row,{...audit,details_json:JSON.stringify({...JSON.parse(audit.details_json),proposal_document_id:doc2})},expected],
    [row,audit,{...expected,sha256:"bad"}]
  ]) assert.equal(proposalPackageCommittedPairMatches(changed,changedAudit,changedExpected),false);
});

function makeDb({afterCommitError=false}={}){
  const sqlite=new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for(const name of ["0001_initial.sql","0015_proposal_delivery.sql"]){
    sqlite.exec(readFileSync(new URL("../../migrations/"+name,import.meta.url),"utf8"));
  }
  const db={
    prepare(sql){
      let params=[];
      return {
        bind(...values){params=values.map(v=>v instanceof Uint8Array?Buffer.from(v):v);return this;},
        async first(){return sqlite.prepare(sql).get(...params)??null;},
        async run(){return sqlite.prepare(sql).run(...params);}
      };
    },
    async batch(statements){
      sqlite.exec("BEGIN");
      try {for(const statement of statements) await statement.run(); sqlite.exec("COMMIT");}
      catch(error){sqlite.exec("ROLLBACK");throw error;}
      if(afterCommitError)throw new Error("synthetic transport failure after actual COMMIT");
      return statements.map(()=>({success:true,meta:{changes:1}}));
    },
    count(table){return Number(sqlite.prepare("SELECT count(*) AS n FROM "+table).get().n)},
    one(sql,...args){return sqlite.prepare(sql).get(...args)},
    close(){sqlite.close();}
  };
  sqlite.prepare("INSERT INTO people(id,full_name,email) VALUES(?,?,?)")
    .run("fictional-person","Fictional In-Memory Owner","never-email@example.invalid");
  sqlite.prepare("INSERT INTO opportunities(id,person_id,interest) VALUES(?,?,?)")
    .run(opportunityId,"fictional-person","Solar");
  sqlite.prepare("INSERT INTO enquiries(id,submission_id,reference,person_id,opportunity_id,email,name,interest,contact_consent) VALUES(?,?,?,?,?,?,?,?,1)")
    .run(enquiryId,"fictional-submission","EWM-UNITTEST45","fictional-person",opportunityId,
      "never-email@example.invalid","Fictional In-Memory Owner","Solar");
  sqlite.prepare("INSERT INTO activity_events(id,enquiry_id,opportunity_id,event_type,summary,details_json) VALUES(?,?,?,?,?,?)")
    .run("pre-existing-event",enquiryId,opportunityId,"existing_note","Keep original unchanged",JSON.stringify({existing:true}));
  return db;
}
function packet(db,documentId=doc1,auditId=event1){
  const details=JSON.stringify({...JSON.parse(testEvent(documentId,auditId).details_json)});
  const statements=[
    db.prepare("INSERT INTO proposal_documents (id,enquiry_id,opportunity_id,opensolar_project_id,proposal_version,filename,sha256,byte_size,file_bytes) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(documentId,enquiryId,opportunityId,projectId,version,"fictional-proposal.pdf",sha256,pdf.length,pdf),
    db.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'proposal_lifecycle_recorded',?,?,?)")
      .bind(auditId,enquiryId,opportunityId,"Fictional internal owner approval only",details,"2026-10-28T10:00:00.000Z"),
  ];
  return {statements,enquiryId,opensolarProjectId:projectId,proposalVersion:version,
    documentId,auditId,sha256,byteSize:pdf.length};
}
function usage(db){return Number(db.one("SELECT used_bytes FROM proposal_document_storage_usage WHERE id=1").used_bytes)}
test("real schema batch stores exactly one PDF and matching owner-only audit",async t=>{
  const db=makeDb();t.after(()=>db.close());
  const old=db.one("SELECT * FROM activity_events WHERE id='pre-existing-event'");
  assert.equal(await commitProposalPackage(db,packet(db)),"created");
  assert.equal(db.count("proposal_documents"),1);
  assert.equal(db.count("activity_events"),2);
  assert.deepEqual(db.one("SELECT * FROM activity_events WHERE id='pre-existing-event'"),old);
  assert.deepEqual(Buffer.from(db.one("SELECT file_bytes FROM proposal_documents WHERE id=?",doc1).file_bytes),pdf);
  assert.equal(usage(db),pdf.length);
  assert.equal(db.one("SELECT id FROM activity_events WHERE id=?",event1).id,event1);
});
test("real UNIQUE handoff rejects competing proposal version without new records",async t=>{
  const db=makeDb();t.after(()=>db.close());
  assert.equal(await commitProposalPackage(db,packet(db)),"created");
  const existing=db.one("SELECT * FROM proposal_documents WHERE id=?",doc1);
  assert.equal(await commitProposalPackage(db,packet(db,doc2,event2)),"duplicate");
  assert.equal(db.count("proposal_documents"),1);
  assert.equal(db.count("activity_events"),2);
  assert.deepEqual(db.one("SELECT * FROM proposal_documents WHERE id=?",doc1),existing);
  assert.equal(usage(db),pdf.length);
});
test("post-COMMIT synthetic transport exception recovers owner approval only when both records exist",async t=>{
  const db=makeDb({afterCommitError:true});t.after(()=>db.close());
  assert.equal(await commitProposalPackage(db,packet(db)),"created");
  assert.equal(db.count("proposal_documents"),1);
  assert.equal(db.count("activity_events"),2);
  assert.equal(usage(db),pdf.length);
});
test("audit conflict rolls back the entire transaction including capacity-trigger usage",async t=>{
  const db=makeDb();t.after(()=>db.close());
  await db.prepare("INSERT INTO activity_events(id,enquiry_id,opportunity_id,event_type,summary,details_json) VALUES(?,?,?,'existing_note',?,?)")
    .bind(event1,enquiryId,opportunityId,"Unrelated pre-existing event","{\"protected\":true}").run();
  const old=db.one("SELECT * FROM activity_events WHERE id='pre-existing-event'");
  await assert.rejects(commitProposalPackage(db,packet(db)),/UNIQUE constraint failed/);
  assert.equal(db.count("proposal_documents"),0);
  assert.equal(db.count("activity_events"),2);
  assert.deepEqual(db.one("SELECT * FROM activity_events WHERE id='pre-existing-event'"),old);
  assert.equal(usage(db),0);
});
test("full storage ledger aborts PDF+audit together with no phantom approval",async t=>{
  const db=makeDb();t.after(()=>db.close());
  await db.prepare("UPDATE proposal_document_storage_usage SET used_bytes=? WHERE id=1")
    .bind(50_000_000-pdf.length+1).run();
  const before=usage(db);
  await assert.rejects(commitProposalPackage(db,packet(db)),/EWM_PROPOSAL_STORAGE_LIMIT/);
  assert.equal(db.count("proposal_documents"),0);
  assert.equal(db.count("activity_events"),1);
  assert.equal(usage(db),before);
});
test("non-atomic or inaccurate batch acknowledgement is never mistaken for verified owner approval",async t=>{
  const db=makeDb();t.after(()=>db.close());
  const input=packet(db);
  await assert.rejects(commitProposalPackage(db,{...input,statements:input.statements.slice(0,1)}),
    /proposal_pdf_and_approval_event_not_verified/);
  assert.equal(db.count("proposal_documents"),1);
  assert.equal(db.count("activity_events"),1);
  assert.equal(usage(db),pdf.length);
});
