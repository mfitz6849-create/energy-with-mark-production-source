// All approved EWM sections share one owner experience.
// These are presentation choices, NOT new customer/workflow statuses.
// The existing protected APIs remain the authority for every completed action.
export const EWM_SECTIONS = Object.freeze([
 {id:1,label:"Public website and 60-second check",owner:"Help a visitor find the right next step",href:"/energy-check/"},
 {id:2,label:"Detailed calculator and financial report",owner:"Review the calculator evidence and report",href:"/calculator/"},
 {id:3,label:"Free personal energy assessment",owner:"Prepare, return or review one assessment",href:"/crm/customers/"},
 {id:4,label:"Assessment follow-ups and consultations",owner:"Deal with one reply or confirmed appointment",href:"/crm/communications/"},
 {id:5,label:"Class A OpenSolar proposals",owner:"Review one proposal and its verified evidence",href:"/crm/proposals/"},
 {id:6,label:"Acceptance, payment and handover",owner:"Confirm one real customer or installer milestone",href:"/crm/proposals/"},
 {id:7,label:"Installation, aftercare and referrals",owner:"Check one installation or aftercare action",href:"/crm/proposals/"},
 {id:8,label:"National prospecting and acquisition",owner:"Review eligible outreach only when a decision is needed",href:"/crm/acquisition/"},
 {id:9,label:"Social production and publication",owner:"Review one finished post and its exact media",href:"/crm/social/#view=review"},
 {id:10,label:"CRM, Today, Calendar and communications",owner:"Complete one saved customer task or permission action",href:"/crm/today/"},
 {id:11,label:"Production infrastructure and security",owner:"Only authorise a genuinely blocked provider or security step",href:"/crm/release/"},
 {id:12,label:"Integration and acceptance",owner:"Review verified operating evidence, not technical reports",href:"/crm/performance/"}
]);

export const OWNER_SOURCES = Object.freeze([
 "customers","assessments","proposals","prospects","social","mail",
 "finance","integrations","diagnostics","knowledge","website"
]);

export function guidedWorkHref(job) {
  if (!job || typeof job !== "object" ||
    !OWNER_SOURCES.includes(job.source) ||
    typeof job.id !== "string" || !job.id || job.id.length > 220 ||
    /[\u0000-\u001f]/.test(job.id)) return null;
  return "/crm/work/?job=" + encodeURIComponent(job.id);
}
export function sectionForJob(source) {
  return ({customers:10,assessments:3,proposals:5,prospects:8,
    social:9,mail:4,finance:6,integrations:11,diagnostics:11,
    knowledge:11,website:1})[source] || 12;
}
export function guideForJob(job) {
  const source=String(job?.source || "");
  const explain={
    customers:{
      why:"Check what happened with this customer and record the next action.",
      instructions:"Review the saved task. When the work is genuinely finished, record the result and the next follow-up. The CRM will check it against the original task.",
      action:"Save outcome and next step",after:"The next task appears on Today after the CRM confirms the update.",
      evidence:"The saved customer task and its original due date."},
    assessments:{
      why:"Work on just one assessment stage.",
      instructions:"Open the guided assessment. It will show only the next stage supported by the customer's saved evidence.",
      action:"Open assessment stage",after:"The next stage opens only after its result is stored.",
      evidence:"Original bill, verified figures, finished report and owner review."},
    proposals:{
      why:"Review one actual Class A proposal decision.",
      instructions:"Check the exact OpenSolar proposal and its installer evidence. Only authorise delivery when the correct PDF, price, link and customer consent are verified.",
      action:"Open this proposal",after:"Continue only when the CRM records the actual provider/customer result.",
      evidence:"Exact OpenSolar record and saved proposal lifecycle events."},
    prospects:{
      why:"Review one batch of outreach that needs a genuine owner decision.",
      instructions:"Check the saved recipients, lawful consent/relevance and the exact draft. Routine compliant sending remains with the approved automation; do not release unverified contacts.",
      action:"Open prepared outreach",after:"The CRM must record a provider result before advancing any lead.",
      evidence:"Recipient-specific consent basis, suppression and exact message."},
    social:{
      why:"Approve only a finished, privately verified post.",
      instructions:"View the exact finished image or video and all its platform captions. ChatGPT has completed creative checks; the business system verifies the original file and exact approval record, without repeating production checks. Approve once or request changes.",
      action:"Approve this exact post",after:"The publishing team schedules it; a provider receipt is required before it counts as published.",
      evidence:"Original private image/video fingerprint, complete captions and saved upstream release evidence."},
    mail:{
      why:"Deal with one real business email.",
      instructions:"Read the exact message first. Reply through the connected mailbox if needed, or mark the review unnecessary. Neither reading nor dismissing a review sends an email.",
      action:"Open exact email",after:"Verify the reply, link or dismissed-review record in the mailbox.",
      evidence:"Connected Lark Inbox message identifier and reply history."},
    finance:{
      why:"Verify a payment or commission decision from evidence.",
      instructions:"Use the actual Class A payment or invoice evidence. Never mark a commission paid from a prediction or verbal estimate.",
      action:"Review verified financial evidence",after:"The CRM updates only after authoritative payment confirmation.",
      evidence:"Installer/provider payment receipt and matched opportunity."},
    integrations:{
      why:"Complete an owner-only connection or permission step.",
      instructions:"Follow the exact setup or reauthorisation required by the saved provider error. Routine technical retries stay with the system.",
      action:"Open connection step",after:"The provider's authenticated readback must confirm success.",
      evidence:"Provider identity, scopes and last successful verified operation."},
    diagnostics:{
      why:"Review a genuine system decision only if the agent cannot safely proceed.",
      instructions:"Let the system steward handle technical repairs. Only an essential owner decision belongs here.",
      action:"Open system health",after:"A deployment and regression check must confirm the correction.",
      evidence:"Production provider status and regression-test result."},
    knowledge:{
      why:"Review a specific source or rights decision, not routine research.",
      instructions:"Check the original evidence and whether the asset can be used commercially. Release nothing without verified rights.",
      action:"Open research evidence",after:"The verified source decision is saved against the item.",
      evidence:"Exact content source, provenance and rights record."},
    website:{
      why:"Review a specific public website issue.",
      instructions:"Check the exact page and evidence. Routine discovery, guides and indexing should be automated.",
      action:"Open website check",after:"Deployment and live page readback verify the fix.",
      evidence:"Live URL, current deployment identity and independent checks."}
  };
  return explain[source] || {why:"Check one saved task",instructions:"Follow the recorded source evidence and the existing approval boundaries.",action:"Open saved work",after:"Continue after verified completion.",evidence:"Source records"};
}

// Owner-reported task completion is not independent external proof.
// Anything requiring a message, provider appointment, assessment, proposal,
// installation, financial settlement or publication stays with its verified flow.
export function ownerReportedCompletionAllowed(title) {
  const action=String(title||"").trim();
  return action.length>2 &&
    !/(?:\b(?:send|email|reply|deliver|book|schedule|assess(?:ment)?|proposal|quote|pay(?:ment)?|invoice|install(?:ation)?|commission|refund|approve|publish|upload|transfer|sign(?:ed|ature)?|contract|confirm\s+completion)\b)/i.test(action);
}

export function safeWorkflowTarget(job) {
  const source=job?.source, section=EWM_SECTIONS[sectionForJob(source)-1];
  const candidate=typeof job?.href==="string"?job.href:"";
  // Only known internal EWM workflow pages. Never use an arbitrary supplied URL.
  if(/^\/crm\/(?:customers|communications|proposals|acquisition|social|performance|calendar-setup|agents|library|release|relationships|today)(?:\/|[?#]|$)/.test(candidate))return candidate;
  return section?.href || "/crm/today/";
}
