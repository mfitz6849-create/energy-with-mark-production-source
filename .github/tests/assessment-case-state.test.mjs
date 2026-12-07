import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessmentCaseIsActive } from "../../functions/assessment-case-state.mjs";

test("active enquiries may continue the consented assessment workflow", () => {
  for (const [enquiry, stage] of [["new","enquiry_received"],["in_progress","assessment_preparing"],["NEW","ASSESSMENT_SENT"]])
    assert.equal(assessmentCaseIsActive(enquiry,stage),true);
});

test("closed or incomplete state must not be eligible for customer-facing assessment work", () => {
  const closed=["closed","closed_not_proceeding","declined","complete"];
  for(const state of closed) {
    assert.equal(assessmentCaseIsActive(state,"enquiry_received"),false);
    assert.equal(assessmentCaseIsActive("new",state),false);
  }
  for(const invalid of [undefined,null,"",0]) {
    assert.equal(assessmentCaseIsActive(invalid,"enquiry_received"),false);
    assert.equal(assessmentCaseIsActive("new",invalid),false);
  }
});

test("assessment handoff and PDF return check case state before preparing or storing data", () => {
  const brief=readFileSync(new URL("../../functions/api/crm/assessment-brief.ts",import.meta.url),"utf8");
  const report=readFileSync(new URL("../../functions/api/crm/assessment-report.ts",import.meta.url),"utf8");
  const approval=readFileSync(new URL("../../functions/api/crm/assessment-approve.ts",import.meta.url),"utf8");
  assert.ok(brief.includes("chatGptHandoff && !assessmentCaseIsActive(enquiry.status, enquiry.stage)"));
  assert.ok(report.includes("!assessmentCaseIsActive(record.status,record.stage)"));
  assert.ok(approval.includes("!assessmentCaseIsActive(r.enquiry_status,r.opportunity_stage)"));
  assert.ok(report.includes("JOIN opportunities o ON o.id=e.opportunity_id"));
  assert.ok(approval.includes("JOIN opportunities o ON o.id=r.opportunity_id"));
});
