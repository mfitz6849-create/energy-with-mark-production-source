// An assessment's saved approval or general case stage is not proof of customer delivery.
// Only the exact saved report plus its matching Lark Sent-folder confirmation qualifies.
export function assessmentFollowUpEvidence(report, isSynthetic=false) {
  if (isSynthetic) return {confirmed:false,reason:"This is an internal synthetic enquiry. Customer follow-up is disabled."};
  if (!report || typeof report!=="object")
    return {confirmed:false,reason:"No saved assessment report was found for this enquiry."};
  if (report.status!=="sent")
    return {confirmed:false,reason:"The selected assessment has not been independently confirmed as sent."};
  if (!/^[0-9a-f]{64}$/i.test(String(report.sha256||"")))
    return {confirmed:false,reason:"The exact report's integrity reference is missing."};
  const delivery=Array.isArray(report.delivery)?report.delivery:[];
  const matches=delivery.filter(d=>d&&d.status==="sent_confirmed"&&
    typeof d.sent_confirmed_at==="string"&&
    Number.isFinite(Date.parse(d.sent_confirmed_at))&&
    Date.parse(d.sent_confirmed_at)<=Date.now());
  if(!matches.length)
    return {confirmed:false,reason:"The exact assessment has no dated Lark Sent-folder confirmation. Check Lark before attempting another send or follow-up."};
  return {confirmed:true,confirmedAt:matches[0].sent_confirmed_at,
    reason:"The exact assessment report has a recorded Lark Sent-folder confirmation."};
}
