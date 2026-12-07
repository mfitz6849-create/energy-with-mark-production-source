// A fresh email is not a confirmed owner job. Only explicit, actionable subject
// lines are eligible for a "check this" notification in Today; others stay in Mail.
const HIGH_STAKES=/(payment (?:failed|declined)|billing account (?:past due|overdue)|account (?:suspension|suspended|at risk)|action required|service interruption|urgent|emergency|security alert|security incident|data breach|unsubscribe request|stop contacting|opt.?out request|customer complaint|formal complaint|quote request|request for quote|assessment question|meeting request)/i;
const ROBOTIC=/(?:noreply|no-reply|do-not-reply|donotreply|newsletter|mailer-daemon|postmaster)@/i;
const LOW=/(?:welcome|weekly|monthly|newsletter|digest|tips|report available|your account insights|tracking report|product update|what's new)/i;
export function isActionableUnlinkedMail(row){
 if(!row||!row.message_id||row.enquiry_id||row.review_decision==="not_required")return false;
 const subject=String(row.subject||"");
 if(LOW.test(subject)&&!HIGH_STAKES.test(subject))return false;
 if(!HIGH_STAKES.test(subject))return false;
 if(ROBOTIC.test(String(row.from_email||""))&&!/(payment|billing|suspens|security|breach|unsubscribe|complaint)/i.test(subject))return false;
 return true;
}
export function todayMailDedupKey(row){
 return String(row.from_email||"").trim().toLowerCase()+"|"+
   String(row.subject||"").trim().toLowerCase().replace(/\b(?:re|fwd):\s*/g,"").replace(/[^a-z0-9]+/g," ").slice(0,110);
}
