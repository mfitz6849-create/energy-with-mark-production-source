const validAttachmentId = value => typeof value === "string" && /^[A-Za-z0-9._:-]{1,160}$/.test(value);

/** Return only bounded metadata for matched customer Inbox attachments; never their contents. */
export function listMatchedInboundAttachments(rows) {
  const seen = new Set();
  const output = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.folder_id !== "INBOX" || typeof row.message_id !== "string" || row.message_id.length > 200) continue;
    let attachments;
    try { attachments = JSON.parse(String(row.attachments_json ?? "")); } catch { continue; }
    if (!Array.isArray(attachments)) continue;
    for (const attachment of attachments.slice(0, 30)) {
      if (!attachment || typeof attachment !== "object" || attachment.is_inline || Number(attachment.attachment_type) === 2 || !validAttachmentId(attachment.id)) continue;
      const key = `${row.message_id}\u0000${attachment.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      output.push({
        message_id: row.message_id,
        attachment_id: attachment.id,
        filename: typeof attachment.filename === "string" ? attachment.filename.slice(0, 180) : "Customer attachment",
        size_bytes: Number.isFinite(Number(attachment.size)) && Number(attachment.size) >= 0 ? Math.min(Number(attachment.size), 100_000_000) : null,
        subject: typeof row.subject === "string" ? row.subject.slice(0, 180) : "(no subject)",
        received_at: typeof row.received_at === "string" ? row.received_at.slice(0, 40) : null,
      });
      if (output.length >= 100) return output;
    }
  }
  return output;
}
