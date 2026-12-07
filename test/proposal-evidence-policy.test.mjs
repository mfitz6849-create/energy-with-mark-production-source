import test from "node:test";
import assert from "node:assert/strict";
import { parseProposalEvidenceUpdate } from "../functions/api/crm/proposal-evidence-policy.mjs";

test("verified evidence requires a source reference and owner verification note", () => {
  const result = parseProposalEvidenceUpdate({
    evidence_key: "ground_level_roof_photos",
    status: "verified",
    source_reference: "email message 01H… / attachment 02",
    owner_note: "Reviewed ground-level images; no roof access requested.",
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.status, "verified");
});

test("received but unverified evidence requires a source reference", () => {
  const result = parseProposalEvidenceUpdate({
    evidence_key: "bill_pages",
    status: "received_unverified",
    source_reference: "",
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /source reference/i);
});

test("still-needed and installer-only statuses require an internal reason", () => {
  for (const status of ["still_needed", "installer_only"]) {
    const result = parseProposalEvidenceUpdate({ evidence_key: "installer_site_review", status });
    assert.equal(result.ok, false);
    assert.match(result.error, /internal note/i);
  }
});

test("rejects unknown items and statuses", () => {
  assert.equal(parseProposalEvidenceUpdate({ evidence_key: "customer_email", status: "verified" }).ok, false);
  assert.equal(parseProposalEvidenceUpdate({ evidence_key: "bill_pages", status: "sent_to_customer" }).ok, false);
});

test("rejects overlong text rather than truncating audit evidence", () => {
  const result = parseProposalEvidenceUpdate({
    evidence_key: "bill_pages",
    status: "verified",
    source_reference: "source",
    owner_note: "x".repeat(801),
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /shorten/i);
});
