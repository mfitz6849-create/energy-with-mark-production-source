import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const crm = await readFile(new URL("../../../crm.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../../../crm.css", import.meta.url), "utf8");

test("owner discussion panel uses the protected current brief and shows only verified approved figures", () => {
  assert.match(crm, /Prepare for a customer call or active email discussion/);
  assert.match(crm, /assessment-brief\?enquiry=/);
  assert.match(crm, /cache: "no-store"/);
  assert.match(crm, /financial\.status === "owner_approved_verified"/);
  assert.match(crm, /No approved, integrity-checked assessment figures are available to quote/);
  assert.match(crm, /append\(text\("p", parts\.join\(" · "\), "crm-note-entry"\)\)/);
  assert.match(crm, /Prepare an evidence-based customer explanation/);
  assert.match(crm, /prepareAssessmentExplanation\(financial, topic\.value\)/);
  assert.match(crm, /does not send or save a message/);
});

test("conversation prep notes remain local until the owner explicitly saves a real conversation", () => {
  assert.match(crm, /Your notes stay in this page until you copy them into the conversation record and save it/);
  assert.match(crm, /Copy notes into the conversation record/);
  assert.match(crm, /Save the conversation record after a real discussion to store them/);
  assert.doesNotMatch(crm, /callPrepContent\.innerHTML/);
  assert.match(styles, /\.crm-call-prep/);
});
