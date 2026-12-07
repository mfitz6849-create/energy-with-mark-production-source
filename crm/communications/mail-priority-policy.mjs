// Shared, conservative inbox classification. A "priority" suggestion is NOT a reply obligation.
// Explicit owner per-message overrides are applied separately by the CRM database.
const OWNER_MAIL = new Set(["mark@energywithmark.com.au"]);
const INTERNAL_SUBJECT = /^(?:\s*(?:re|fw|fwd)\s*:\s*)*(?:EWM[ _-]|ENERGY WITH MARK\s+(?:CAMPAIGN|RESEARCH|OUTREACH|VIDEO|SOCIAL|PROSPECT|AGENT)|CHATGPT\s+(?:TASK|RESEARCH|OUTREACH))/i;
const INTERNAL_BODY = /"schema"\s*:\s*"ewm-(?:campaign|chatgpt|acquisition|prospect|social|video)|"batch_id"\s*:\s*"[0-9a-f-]{15,}/i;
const PLATFORM_SENDER = /(?:^|[.@-])(?:noreply|no-reply|do-not-reply|donotreply|mailer-daemon|postmaster|notifications?|newsletter|marketing|alerts?|updates|digest)(?:[.@-]|$)/i;
const ROUTINE_MARKETING = /(?:newsletter|weekly (?:roundup|digest|report)|monthly (?:digest|report)|product (?:news|updates)|welcome to|marketing tips|growth tips|flows start|webinar|upgrade your plan|special offer|account insights|analytics report|new features|you might like|unsubscribe here|campaign research|outreach preview|qualified outreach)/i;
const CRITICAL_SECURITY = /(?:security (?:alert|incident|breach)|unauthori[sz]ed (?:access|login)|suspicious (?:activity|sign.in)|account (?:compromised|locked|at risk|suspended)|data breach|service interruption|outage affecting|account suspension)/i;
const CRITICAL_FINANCIAL = /(?:payment (?:failed|declined)|past.due (?:invoice|payment)|invoice overdue|billing (?:failure|problem)|service will be suspended|chargeback|fraud alert)/i;
const CUSTOMER_ACTION = /(?:request for (?:quote|proposal|assessment)|quote request|solar (?:quote|enquiry|inquiry)|battery (?:quote|enquiry|inquiry)|energy assessment (?:request|question)|question about (?:solar|battery|assessment)|customer (?:complaint|enquiry)|please (?:call|reply|respond)|meeting request|appointment request)/i;
const COMPLIANCE = /(?:unsubscribe request|remove me from your list|stop contacting me|opt.out request|formal complaint)/i;
const OWNER_DOMAIN="energywithmark.com.au";
export function classifyMail(item={}){
 const subject=String(item.subject||"").trim();
 const preview=String(item.body_preview||item.preview||"").slice(0,450);
 const from=String(item.from_email||"").trim().toLowerCase();
 const linked=Boolean(item.enquiry_id);
 // Machine-generated EWM packets always belong in reports, even if they contain
 // terms such as "proposal", "assessment" or "outreach" in their JSON body.
 const owner=OWNER_MAIL.has(from);
 const internal=INTERNAL_SUBJECT.test(subject)||(owner&&INTERNAL_BODY.test(preview));
 if(internal)return {priority:"other",category:"internal",reason:"Internal EWM automation or campaign report"};
 if(owner)return {priority:"normal",category:"correspondence",reason:"Mail from your own address (not a verified customer request)"};
 // A sensitive operational notice from a provider is important even if it is
 // automatically generated. Do not suppress security/billing risks as newsletters.
 if(CRITICAL_SECURITY.test(subject)||CRITICAL_FINANCIAL.test(subject)||COMPLIANCE.test(subject)){
  return {priority:"important",category:"business_alert",reason:"Security, billing or compliance action to check"};
 }
 // A verified linked customer message gets priority, but an automated digest
 // cannot become a customer action merely because the body mentions energy.
 if(linked&&!ROUTINE_MARKETING.test(subject)&&!PLATFORM_SENDER.test(from))
  return {priority:"important",category:"customer",reason:"Correspondence linked to a customer"};
 if(ROUTINE_MARKETING.test(subject)||PLATFORM_SENDER.test(from))
  return {priority:"other",category:"routine",reason:"Newsletter, platform notice or automated update"};
 if(CUSTOMER_ACTION.test(subject))
  return {priority:"important",category:"potential_customer",reason:"Possible customer request; verify sender"};
 // Sender existence alone never establishes importance or an obligation to reply.
 return {priority:"normal",category:"correspondence",reason:"Ordinary correspondence; review in All Inbox"};
}
