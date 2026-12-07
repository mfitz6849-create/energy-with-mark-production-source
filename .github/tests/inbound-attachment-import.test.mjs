
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cleanInboundAttachmentFilename,
  detectBillDocumentMime,
  hasBillStorageConsent,
} from "../../functions/api/crm/communications/_attachment-import-policy.mjs";

test("email attachment import requires the recorded customer storage consent scope and version", () => {
  assert.equal(hasBillStorageConsent(JSON.stringify({
    consent_scope: "store_bill_documents_for_requested_assessment",
    consent_text_version: "bill-document-storage-v1",
    consent_recorded_at: "2026-10-28T02:00:00.000Z",
  })), true);
  assert.equal(hasBillStorageConsent(JSON.stringify({
    consent_scope: "customer_selected_pdf_text_conversion_for_owner_review",
    consent_text_version: "pdf-text-conversion-v1",
    consent_recorded_at: "2026-10-28T02:00:00.000Z",
  })), false);
  assert.equal(hasBillStorageConsent(null), false);
  assert.equal(hasBillStorageConsent("bad-json"), false);
});

test("inbound file signatures, not provider labels, select allowed document types", () => {
  assert.equal(detectBillDocumentMime(new TextEncoder().encode("%PDF-1.7")), "application/pdf");
  assert.equal(detectBillDocumentMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])), "image/jpeg");
  assert.equal(detectBillDocumentMime(Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])), "image/png");
  assert.equal(detectBillDocumentMime(Uint8Array.from([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50])), "image/webp");
  assert.equal(detectBillDocumentMime(new TextEncoder().encode("<html>not a bill</html>")), null);
});

test("attachment filenames lose paths and control characters", () => {
  assert.equal(cleanInboundAttachmentFilename("../../bill.pdf"), "bill.pdf");
  assert.equal(cleanInboundAttachmentFilename("bad\nname.pdf"), "badname.pdf");
});

test("communications UI offers an owner-triggered evidence import using text rendering", () => {
  const source = readFileSync(new URL("../../communications.js", import.meta.url), "utf8");
  assert.match(source, /Add to case evidence/);
  assert.match(source, /api\/crm\/communications\/attachment/);
  assert.match(source, /textContent/);
});
