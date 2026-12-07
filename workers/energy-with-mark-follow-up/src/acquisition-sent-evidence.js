const normalAddress = value => String(value || "").trim().toLowerCase();

// The caller provides a delivery row only when Lark accepted it. Require the
// provider ID, exact subject and single recipient to match the sent-folder item.
export function matchesAcceptedAcquisitionSentMessage(message, delivery, recipients) {
  if (!message?.message_id || !delivery || !Array.isArray(recipients) || recipients.length !== 1) {
    return false;
  }
  const expectedSubject = String(delivery.expected_subject || "");
  const contactEmail = normalAddress(delivery.contact_email);
  return message.message_id === delivery.provider_message_id &&
    Boolean(expectedSubject) && message.subject === expectedSubject &&
    Boolean(contactEmail) && normalAddress(recipients[0]) === contactEmail;
}
