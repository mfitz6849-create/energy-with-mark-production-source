import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { Buffer } from "node:buffer";
import { commitAssessmentReport } from "../../functions/assessment-report-storage-result.mjs";

const enquiryId = "abdf7303-a509-4516-a9de-64bc25b079e9";
const handoffId = "f24990d4-d370-4a15-a10c-f272a47ab7aa";
const firstReportId = "cb5366be-965a-424a-a2b1-6b2fa1f4de50";
const secondReportId = "95403cec-1f14-47ba-9ebf-431574e43e13";
const reportSha = "a".repeat(64);
const pdf = Buffer.from("%PDF-1.4\n% New in-memory-only fictional PDF\n%%EOF\n");

function makeSqliteD1({ afterCommitError = false } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of ["0001_initial.sql", "0016_assessment_reports.sql"]) {
    sqlite.exec(readFileSync(new URL("../../migrations/" + file, import.meta.url), "utf8"));
  }
  const db = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) {
          values = args.map(value => value instanceof Uint8Array ? Buffer.from(value) : value);
          return this;
        },
        async first() { return sqlite.prepare(sql).get(...values) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...values) }; },
        async run() { return sqlite.prepare(sql).run(...values); },
      };
    },
    async batch(statements) {
      const results = [];
      sqlite.exec("BEGIN");
      try {
        for (const statement of statements) {
          const before = sqlite.prepare("SELECT total_changes() AS changes").get().changes;
          await statement.run();
          const after = sqlite.prepare("SELECT total_changes() AS changes").get().changes;
          results.push({ success: true, meta: { changes: Number(after - before) } });
        }
        sqlite.exec("COMMIT");
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
      if (afterCommitError) throw new Error("synthetic transport exception AFTER real SQLite commit");
      return results;
    },
    count(table) { return Number(sqlite.prepare("SELECT COUNT(*) AS count FROM " + table).get().count); },
    one(sql, ...args) { return sqlite.prepare(sql).get(...args); },
    close() { sqlite.close(); },
  };
  const insert=(sql,...args)=>sqlite.prepare(sql).run(...args);
  insert("INSERT INTO people (id,full_name,email) VALUES (?,?,?)",
    "fictional-person", "Isolated In-Memory Person", "never-send@example.invalid");
  insert("INSERT INTO opportunities (id,person_id,interest) VALUES (?,?,?)",
    "fictional-opportunity", "fictional-person", "Solar");
  insert("INSERT INTO enquiries (id,submission_id,reference,person_id,opportunity_id,email,name,interest,contact_consent) VALUES (?,?,?,?,?,?,?,?,1)",
    enquiryId, "test-not-a-real-submission", "EWM-UNITTEST01", "fictional-person",
    "fictional-opportunity", "never-send@example.invalid", "Isolated In-Memory Person", "Solar");
  insert("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json) VALUES (?,?,?,?,?,?)",
    "preexisting-unrelated-event", enquiryId, "fictional-opportunity", "existing_note", "No outgoing message", "{\"original\":true}");
  return db;
}

function statements(db, reportId) {
  const t = "2026-10-28T00:00:00.000Z";
  const report = db.prepare("INSERT INTO assessment_reports (id,enquiry_id,opportunity_id,handoff_id,handoff_sha256,filename,mime_type,byte_size,sha256,file_bytes,manifest_json,status,owner_email,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'owner_review',?,?,?)")
    .bind(reportId,enquiryId,"fictional-opportunity",handoffId,"b".repeat(64),
      "isolated-unit-test.pdf","application/pdf",pdf.length,reportSha,pdf,
      "{\"source\":\"isolated_sqlite_fixture\"}","mark@energywithmark.com.au",t,t);
  const audit = db.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'assessment_chatgpt_report_returned',?,?,?)")
    .bind("assessment-report-returned:"+reportId,enquiryId,"fictional-opportunity",
      "Isolated SQLite test only",JSON.stringify({report_id:reportId,customer_contacted:false}),t);
  return [report,audit];
}
function commit(db, reportId) {
  return commitAssessmentReport(db,{
    statements:statements(db,reportId), enquiryId,handoffId,reportId,
    sha256:reportSha,byteSize:pdf.length,
  });
}

test("SQLite migration trigger commits exactly one assessment and one audit, retains original rows", async t=>{
  const db=makeSqliteD1();t.after(()=>db.close());
  const original = db.one("SELECT * FROM activity_events WHERE id=?", "preexisting-unrelated-event");
  const priorUsage = Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes);
  assert.equal(await commit(db,firstReportId),"created");
  assert.equal(db.count("assessment_reports"),1);
  assert.equal(db.count("activity_events"),2);
  assert.deepEqual(db.one("SELECT * FROM activity_events WHERE id=?","preexisting-unrelated-event"),original);
  const saved=db.one("SELECT * FROM assessment_reports WHERE id=?",firstReportId);
  assert.equal(saved.handoff_id,handoffId);
  assert.equal(saved.status,"owner_review");
  assert.equal(saved.sha256,reportSha);
  assert.deepEqual(Buffer.from(saved.file_bytes),pdf);
  assert.equal(db.one("SELECT id FROM activity_events WHERE id=?","assessment-report-returned:"+firstReportId).id,
    "assessment-report-returned:"+firstReportId);
  assert.equal(Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes)-priorUsage,pdf.length);
});

test("SQLite unique-handoff conflict returns duplicate without a second audit or ledger change",async t=>{
  const db=makeSqliteD1();t.after(()=>db.close());
  assert.equal(await commit(db,firstReportId),"created");
  const previous=db.one("SELECT * FROM assessment_reports WHERE id=?",firstReportId);
  const usage=Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes);
  assert.equal(await commit(db,secondReportId),"duplicate");
  assert.equal(db.count("assessment_reports"),1);
  assert.equal(db.count("activity_events"),2);
  assert.deepEqual(db.one("SELECT * FROM assessment_reports WHERE id=?",firstReportId),previous);
  assert.equal(Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes),usage);
  assert.equal(db.one("SELECT id FROM activity_events WHERE id=?","assessment-report-returned:"+secondReportId),undefined);
});

test("SQLite committed report and audit recover from simulated post-commit transport failure",async t=>{
  const db=makeSqliteD1({afterCommitError:true});t.after(()=>db.close());
  assert.equal(await commit(db,firstReportId),"created");
  assert.equal(db.count("assessment_reports"),1);
  assert.equal(db.count("activity_events"),2);
  assert.equal(Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes),pdf.length);
});

test("SQLite audit-ID collision rolls back the PDF insert, storage trigger and all partial writes",async t=>{
  const db=makeSqliteD1();t.after(()=>db.close());
  const original=db.one("SELECT * FROM activity_events WHERE id=?","preexisting-unrelated-event");
  await db.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json) VALUES (?,?,?,'existing_note',?,?)")
    .bind("assessment-report-returned:"+firstReportId,enquiryId,"fictional-opportunity",
      "Preexisting collision — leave intact","{\"protected\":true}").run();
  const usage=Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes);
  await assert.rejects(commit(db,firstReportId),/UNIQUE constraint failed/);
  assert.equal(db.count("assessment_reports"),0);
  assert.equal(db.count("activity_events"),2);
  assert.deepEqual(db.one("SELECT * FROM activity_events WHERE id=?","preexisting-unrelated-event"),original);
  assert.equal(Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes),usage);
});

test("SQLite storage-cap trigger blocks entire batch without adding report, audit or usage",async t=>{
  const db=makeSqliteD1();t.after(()=>db.close());
  await db.prepare("UPDATE assessment_report_storage_usage SET used_bytes=? WHERE id=1")
    .bind(50_000_000-pdf.length+1).run();
  const original=Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes);
  await assert.rejects(commit(db,firstReportId),/EWM_ASSESSMENT_REPORT_STORAGE_LIMIT/);
  assert.equal(db.count("assessment_reports"),0);
  assert.equal(db.count("activity_events"),1);
  assert.equal(Number(db.one("SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1").used_bytes),original);
});
