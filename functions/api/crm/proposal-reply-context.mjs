function validTimestamp(value) {
  const parsed = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function matchProposalReplyToVersion(inbound, sentMessages, lifecycle) {
  const threadId = typeof inbound?.thread_id === "string" ? inbound.thread_id.trim() : "";
  const receivedAt = validTimestamp(inbound?.received_at);
  if (!threadId || receivedAt === null || !Array.isArray(sentMessages) || !Array.isArray(lifecycle)) {
    return { link_status: "unmatched" };
  }

  const candidates = [];
  for (const record of lifecycle) {
    if (record?.action !== "sent_confirmed" || typeof record.sent_message_id !== "string") continue;
    const sent = sentMessages.find(item => item?.message_id === record.sent_message_id);
    const sentAt = validTimestamp(sent?.received_at);
    if (!sent || sent.thread_id !== threadId || sentAt === null || receivedAt <= sentAt) continue;
    candidates.push(record);
  }

  const unique = [...new Map(candidates.map(record => [record.sent_message_id, record])).values()];
  if (unique.length !== 1) {
    return { link_status: unique.length > 1 ? "ambiguous" : "unmatched" };
  }
  const record = unique[0];
  return {
    link_status: "linked",
    sent_message_id: record.sent_message_id,
    opensolar_project_id: record.opensolar_project_id,
    proposal_version: record.proposal_version,
  };
}
