import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { compareProtectedD1Rows, PROTECTED_TABLES, SNAPSHOT_SCHEMA } from "../scripts/d1-original-row-audit.mjs";

const key = randomBytes(32);
const id = "8ba3fbec-45bf-4944-be51-ad9df301dd1d";
const baseline = () => {
  const tables = Object.fromEntries(PROTECTED_TABLES.map(name=>[name,[]]));
  tables.people.push({id:"owner-fictional",email:"fictional-private@example.invalid",details:{b:2,a:1}});
  tables.enquiries.push({id:"enquiry-fictional",person_id:"owner-fictional",message:"PRIVATE FICTIONAL DETAILS"});
  tables.bill_documents.push({id:"bill-fictional",enquiry_id:"enquiry-fictional",file_bytes:[1,2,3],sha256:"a".repeat(64)});
  tables.activity_events.push({id:"earlier-audit",event_type:"existing",details_json:"{\"private\":true}"});
  tables.assessment_reports.push({id:"existing-report",sha256:"b".repeat(64),status:"rejected"});
  return {schema:SNAPSHOT_SCHEMA,source:{
    database_id:id,captured_at:"2026-10-28T00:00:00.000Z",
    complete_read_only_export:true, assessment_storage_used_bytes:100,
    table_row_counts:Object.fromEntries(PROTECTED_TABLES.map(name=>[name,tables[name].length])),
  },tables};
};
const next = snapshot => structuredClone(snapshot);
const update = (data) => {
  data.source.captured_at="2026-10-28T00:01:00.000Z";
  data.source.table_row_counts=Object.fromEntries(PROTECTED_TABLES.map(name=>[name,data.tables[name].length]));
  return data;
};
const reviewAdditions = data => {
  data.tables.assessment_reports.push({id:"new-report",sha256:"c".repeat(64),status:"owner_review",byte_size:123});
  data.tables.activity_events.push({id:"assessment-report-returned:new-report",event_type:"assessment_chatgpt_report_returned"});
  data.source.assessment_storage_used_bytes += 123;
  return update(data);
};
const compare = (a,b,opts={}) => compareProtectedD1Rows(a,b,{hmacKey:key,...opts});

test("a new assessment and matching audit preserve every pre-existing protected customer and bill row",()=>{
  const before=baseline(),after=reviewAdditions(next(before));
  const result=compare(before,after,{expectedAdditions:{assessment_reports:1,activity_events:1},expectedStorageDelta:123});
  assert.equal(result.passed,true);
  assert.equal(result.allOriginalRowsPreserved,true);
  assert.equal(result.ledger.actualDeltaBytes,123);
  assert.equal(result.tables.find(row=>row.table==="bill_documents").missingPriorRows,0);
  assert.doesNotMatch(JSON.stringify(result),/fictional-private|PRIVATE FICTIONAL DETAILS|file_bytes|new-report/);
});

test("a duplicate HTTP 409 produces no new rows and no new storage usage",()=>{
  const before=reviewAdditions(baseline()),after=update(next(before));
  assert.equal(compare(before,after).passed,true);
  after.tables.activity_events.push({id:"unexpected-event"});
  update(after);
  assert.equal(compare(before,after).passed,false);
});

test("old customer rows changed or removed fail even when row counts remain equal",()=>{
  const before=baseline(),after=reviewAdditions(next(before));
  after.tables.people[0].email="changed-private@example.invalid";
  assert.equal(compare(before,update(after),{expectedAdditions:{assessment_reports:1,activity_events:1},expectedStorageDelta:123}).passed,false);
  const original=baseline(),removed=reviewAdditions(next(original));
  removed.tables.bill_documents=[];
  update(removed);
  const result=compare(original,removed,{expectedAdditions:{assessment_reports:1,activity_events:1},expectedStorageDelta:123});
  assert.equal(result.passed,false);
  assert.equal(result.tables.find(row=>row.table==="bill_documents").missingPriorRows,1);
});

test("unexpected additions, invalid ledger delta and incorrect expected counts fail closed",()=>{
  const before=baseline(),after=reviewAdditions(next(before));
  assert.equal(compare(before,after).passed,false);
  assert.equal(compare(before,after,{expectedAdditions:{assessment_reports:1,activity_events:1},expectedStorageDelta:122}).passed,false);
  after.tables.enquiries.push({id:"unexpected-new-enquiry"});
  update(after);
  const result=compare(before,after,{expectedAdditions:{assessment_reports:1,activity_events:1},expectedStorageDelta:123});
  assert.equal(result.passed,false);
  assert.equal(result.tables.find(row=>row.table==="enquiries").addedRows,1);
});

test("incomplete, stale, inconsistent or wrong-database snapshots cannot certify preservation",()=>{
  const before=baseline(),after=update(next(before));
  assert.throws(()=>compare(before,{...after,source:{...after.source,database_id:"11111111-1111-1111-1111-111111111111"}}),/same D1 database/);
  assert.throws(()=>compare(before,{...after,source:{...after.source,captured_at:"2020-01-01T00:00:00Z"}}),/chronological/);
  const partial=next(after);delete partial.tables.bill_documents;
  assert.throws(()=>compare(before,partial),/Every protected table/);
  const truncated=next(after);truncated.tables.people=[];
  assert.throws(()=>compare(before,truncated),/Incomplete or inconsistent/);
  const unaudited=next(after);unaudited.source.complete_read_only_export=false;
  assert.throws(()=>compare(before,unaudited),/full-export assertion/);
  assert.throws(()=>compare(before,after,{expectedAdditions:{unknown_table:1}}),/Expected changes/);
  assert.throws(()=>compare(before,after,{hmacKey:Buffer.from("short")}),/key material/);
});

test("property order does not alter canonical row equality",()=>{
  const before=baseline(),after=update(next(before));
  after.tables.people[0]={details:{a:1,b:2},email:"fictional-private@example.invalid",id:"owner-fictional"};
  assert.equal(compare(before,after).passed,true);
});
