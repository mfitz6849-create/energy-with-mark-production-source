import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../../crm.js", import.meta.url), "utf8").replace(/\r\n/g,"\n");

function readFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `missing ${name}`);
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(end, -1, `unterminated ${name}`);
  return vm.runInNewContext(source.slice(start, end + 2) + `\n${name}`);
}

const billReviewCandidateText = readFunction("billReviewCandidateText");
const billReviewGapText = readFunction("billReviewGapText");

test("owner CRM labels conflicting readings and keeps their source visible", () => {
  const renderedText = billReviewCandidateText("total_usage_kwh", {
    candidate: "420",
    status: "conflicting_candidates",
    evidence: "Total usage: 420 kWh",
  });
  assert.match(renderedText, /conflicting readings/i);
  assert.match(renderedText, /compare with the original/i);
  assert.match(renderedText, /Total usage: 420 kWh/);
});

test("owner CRM shows material gap reasons and a question only after original-file review", () => {
  const renderedText = billReviewGapText({
    field: "usage_rate",
    why_it_matters: "This rate affects the comparison.",
    owner_action: "Check the original bill; ask only if it remains unclear.",
    customer_question_draft: "Could you confirm the usage rate?",
  });
  assert.match(renderedText, /affects the comparison/i);
  assert.match(renderedText, /Check the original bill/i);
  assert.match(renderedText, /Possible customer question after checking the original/i);
  assert.match(renderedText, /Could you confirm the usage rate/i);
});

test("CRM render uses textContent helper for candidate and gap copy", () => {
  assert.ok(source.includes('candidateList.append(text("li", billReviewCandidateText(field, candidate), className));'));
  assert.ok(source.includes('gapList.append(text("li", billReviewGapText(gap)));'));
  assert.ok(source.includes("review?.estimate_guidance?.note"));
});

test("CRM renders bill arithmetic as candidates with explicit owner-review caution", () => {
 assert.ok(source.includes("Candidate bill arithmetic — owner review only"));
 assert.ok(source.includes("arithmetic.residual_to_total_candidate_aud"));
 assert.ok(source.includes('text("p", arithmetic.note || "Compare all candidates with the original bill; nothing is verified.", "crm-file-safety")'));
});


test("owner CRM renders bill quality flags as text and keeps hold conditions visible", async () => {
  const source = readFileSync(new URL("../../crm.js", import.meta.url), "utf8");
  assert.match(source, /quality_flags/);
  assert.match(source, /Bill completeness and complexity checks/);
  assert.match(source, /qualityList\.append\(text\("li"/);
  assert.match(source, /flag\?\.severity === "hold"/);
});
