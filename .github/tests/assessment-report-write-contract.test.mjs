import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  assessmentReportBatchWasWritten,
  assessmentReportCommittedPairMatches,
  commitAssessmentReport,
} from "../../functions/assessment-report-storage-result.mjs";

const id = "8dfb9ac0-55b0-48cd-8620-1ff1d400dbca";
const sha256 = "9".repeat(64);
const byteSize = 32_000;
const saved = { id, sha256, byte_size: byteSize };
const event = { id: "assessment-report-returned:" + id };
const expected = { id, sha256, byteSize };

test("D1 assessment report trigger changes do not falsely reject the committed batch", () => {
  assert.equal(assessmentReportBatchWasWritten([
    { success: true, meta: { changes: 2 } },
    { success: true, meta: { changes: 1 } },
  ]), true);
  assert.equal(assessmentReportBatchWasWritten([
    { success: true, meta: { changes: 3 } },
    { success: true, meta: { changes: 1 } },
  ]), true);
  for (const results of [
    null,
    [],
    [{ success: true, meta: { changes: 2 } }],
    [{ success: true, meta: { changes: 0 } }, { success: true, meta: { changes: 1 } }],
    [{ success: true, meta: { changes: 2 } }, { success: false, meta: { changes: 1 } }],
    [{ success: true, meta: {} }, { success: true, meta: { changes: 1 } }],
  ]) assert.equal(assessmentReportBatchWasWritten(results), false);
});

test("ambiguous D1 write is accepted only with exact report and matching audit", () => {
  assert.equal(assessmentReportCommittedPairMatches(saved, event, expected), true);
  for (const [report, audit, data] of [
    [null, event, expected],
    [saved, null, expected],
    [{ ...saved, id: "other" }, event, expected],
    [{ ...saved, sha256: "a".repeat(64) }, event, expected],
    [{ ...saved, byte_size: byteSize + 1 }, event, expected],
    [saved, { id: "other-event" }, expected],
    [saved, event, { ...expected, sha256: "bad" }],
    [saved, event, { ...expected, byteSize: 0 }],
    [saved, event, { ...expected, id: null }],
  ]) assert.equal(assessmentReportCommittedPairMatches(report, audit, data), false);
});

test("assessment upload route preserves real 201, duplicate 409 and no-contact outcomes", async () => {
  const route = await readFile(new URL("../../functions/api/crm/assessment-report.ts", import.meta.url), "utf8");
  assert.match(route, /const existing=await env.DB.prepare\("SELECT id FROM assessment_reports WHERE enquiry_id=\? AND handoff_id=\? LIMIT 1"\)/);
  assert.match(route, /if\(existing\)return json\(\{error:"A report is already saved for this handoff/);
  assert.match(route, /const writeOutcome=await commitAssessmentReport\(env\.DB,\{/);
  assert.match(route, /statements,enquiryId,handoffId,reportId:id,sha256:sha,byteSize:bytes\.length/);
  assert.match(route, /if\(writeOutcome==="duplicate"\)return json\(\{error:"A report is already saved for this handoff.*409\)/);

  assert.match(route, /customer_contacted:false\},201\)/);
  assert.doesNotMatch(route, /fetch\(["']https?:\/\/(?:api\.)?(?:larksuite|opensolar)/);
});

function fakeD1({ batchResult, batchError, occupant = null, report = saved, audit = event } = {}) {
  const calls = [];
  return {
    calls,
    async batch(statements) {
      calls.push({ operation: "batch", statements });
      if (batchError) throw batchError;
      return batchResult;
    },
    prepare(sql) {
      return {
        bind(...params) {
          calls.push({ operation: "read", sql, params });
          return {
            async first() {
              if (sql.includes("FROM assessment_reports WHERE id=? AND enquiry_id=? AND handoff_id=?"))
                return report;
              if (sql.includes("FROM assessment_reports WHERE enquiry_id=? AND handoff_id=?"))
                return occupant;
              if (sql.includes("FROM activity_events WHERE id=? AND enquiry_id=?"))
                return audit;
              throw new Error("Unexpected query: " + sql);
            },
          };
        },
      };
    },
  };
}
const args = { statements: ["PDF insert", "audit insert"], enquiryId: "6c531455-3f0e-4db6-9d1d-542c311f8011", handoffId: "e60b5c4b-5ef8-464b-a13d-379d4c8a2f91", reportId: id, sha256, byteSize };

test("normal D1 trigger-inclusive batch produces created without duplicate reads", async () => {
  const db = fakeD1({ batchResult: [{success:true,meta:{changes:2}}, {success:true,meta:{changes:1}}] });
  assert.equal(await commitAssessmentReport(db,args), "created");
  assert.deepEqual(db.calls,[{operation:"batch",statements:args.statements}]);
});

test("ambiguous metadata requires the exact committed report plus audit", async () => {
  const ambiguous=[{success:true,meta:{changes:0}}, {success:true,meta:{changes:1}}];
  const db=fakeD1({batchResult:ambiguous});
  assert.equal(await commitAssessmentReport(db,args),"created");
  assert.equal(db.calls.length,3);
  assert.deepEqual(db.calls[1].params,[id,args.enquiryId,args.handoffId]);
  assert.deepEqual(db.calls[2].params,["assessment-report-returned:"+id,args.enquiryId]);
  for(const bad of [{report:null},{report:{...saved,sha256:"a".repeat(64)}},{audit:null},{audit:{id:"wrong"}}]){
    const incomplete=fakeD1({batchResult:ambiguous,...bad});
    await assert.rejects(commitAssessmentReport(incomplete,args),/report_audit_not_recorded/);
  }
});

test("post-commit transport failure recovers only the current request's complete pair", async () => {
  const failure=new Error("D1 batch transport failed after commit");
  const own=fakeD1({batchError:failure,occupant:saved});
  assert.equal(await commitAssessmentReport(own,args),"created");
  assert.deepEqual(own.calls[1].params,[args.enquiryId,args.handoffId]);
  assert.equal(own.calls.length,4);
  const missingAudit=fakeD1({batchError:failure,occupant:saved,audit:null});
  await assert.rejects(commitAssessmentReport(missingAudit,args),error=>error===failure);
});

test("concurrent handoff winner is reported as duplicate, not false success", async () => {
  const failure=new Error("UNIQUE constraint failed");
  const competing=fakeD1({batchError:failure,occupant:{...saved,id:"another-upload-id"}});
  assert.equal(await commitAssessmentReport(competing,args),"duplicate");
  assert.equal(competing.calls.length,2);
  const empty=fakeD1({batchError:failure,occupant:null});
  await assert.rejects(commitAssessmentReport(empty,args),error=>error===failure);
});
