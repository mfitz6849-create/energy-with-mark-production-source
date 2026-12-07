import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { decodeProposalPdf } from "../functions/api/crm/proposal-document-policy.mjs";

const base64 = value => Buffer.from(value).toString("base64");
const hash = value => createHash("sha256").update(value).digest("hex");
const fixture = Buffer.from("%PDF-1.7\nMock proposal PDF fixture\n%%EOF");

test("accepts only the exact PDF bytes whose SHA-256 the owner reviewed", async () => {
  const result = await decodeProposalPdf(base64(fixture), hash(fixture));
  assert.equal(result.ok, true);
  assert.equal(result.sha256, hash(fixture));
  assert.deepEqual(Buffer.from(result.bytes), fixture);
});

test("fails closed for non-PDF, malformed base64, oversize and checksum mismatch", async () => {
  assert.equal((await decodeProposalPdf(base64("not a pdf"), hash("not a pdf"))).ok, false);
  assert.equal((await decodeProposalPdf("%%%bad%%%", "0".repeat(64))).ok, false);
  const oversized = Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(1_800_000)]);
  assert.equal((await decodeProposalPdf(base64(oversized), hash(oversized))).ok, false);
  assert.equal((await decodeProposalPdf(base64(fixture), "0".repeat(64))).error.includes("checksum"), true);
});
