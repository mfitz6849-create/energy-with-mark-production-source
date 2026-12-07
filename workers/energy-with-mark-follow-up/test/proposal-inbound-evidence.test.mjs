import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { listMatchedInboundAttachments } from "../../../functions/api/crm/inbound-evidence.mjs";

test("lists only bounded, unique, non-inline attachments from matched Inbox messages", () => {
  const rows = [
    { folder_id: "INBOX", message_id: "msg-1", subject: "Evidence", attachments_json: JSON.stringify([
      { id: "file-1", filename: "switchboard.jpg", size: 1024 },
      { id: "inline-1", filename: "logo.png", is_inline: true },
      { id: "embedded-1", attachment_type: 2 },
      { id: "bad id", filename: "bad.txt" },
    ]) },
    { folder_id: "SENT", message_id: "msg-2", attachments_json: JSON.stringify([{ id: "file-2" }]) },
    { folder_id: "INBOX", message_id: "msg-1", attachments_json: JSON.stringify([{ id: "file-1", filename: "duplicate.jpg" }]) },
  ];
  assert.deepEqual(listMatchedInboundAttachments(rows), [{
    message_id: "msg-1", attachment_id: "file-1", filename: "switchboard.jpg", size_bytes: 1024,
    subject: "Evidence", received_at: null,
  }]);
});

test("proposal readiness connects an exact matched customer attachment to owner-reviewed evidence", async () => {
  const [api, ui] = await Promise.all([
    readFile(new URL("../../../functions/api/crm/proposal-readiness.ts", import.meta.url), "utf8"),
    readFile(new URL("../../../crm/proposals/proposals.js", import.meta.url), "utf8"),
  ]);
  assert.match(api, /folder_id='INBOX' AND enquiry_id=\?/);
  assert.match(api, /inbound_attachments: listMatchedInboundAttachments/);
  assert.match(ui, /communications\/attachment\?message_id=/);
  assert.match(ui, /received_unverified/);
  assert.match(ui, /Choose its evidence type and save the checklist record/);
  assert.doesNotMatch(ui, /Record as received — unverified/);
});
