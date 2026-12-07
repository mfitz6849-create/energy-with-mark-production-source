// Proposal presentation policy: no invented offers, payment amounts or technical approvals.
export const EMAIL_MAX=6000;
export function openSolarLink(value){
 if(typeof value!=="string"||!value.trim()||value.length>700)return null;
 try{const u=new URL(value.trim());if(u.protocol!=="https:"||u.username||u.password)return null;
 const h=u.hostname.toLowerCase();
 if(h!=="opensolar.com"&&!h.endsWith(".opensolar.com"))return null;
 return u.toString();}catch{return null;}
}
export function safeField(value,max=180){return typeof value==="string"&&value.trim().length<=max&&
 !/[\x00-\x1f\x7f]/.test(value)?value.trim():null;}
export function proposalEmailTail(customerUrl){
 return [
  "You can view your proposal securely here:",customerUrl,"",
  "Please review the design, any options actually shown and the full terms in OpenSolar. If you decide to proceed, OpenSolar will guide you through the acceptance and contract-signing steps. If a deposit applies to your selected option, the authorised OpenSolar checkout will show the amount and payment instructions before you commit; please do not make a payment based on this email alone.","",
  "I'd welcome the opportunity to talk you through the proposal personally, explain the options and answer any questions. Simply reply to this email and we'll arrange a suitable time. There's no purchase obligation just from receiving this proposal."
 ].join("\n");
}
export function safeEmailIntro({firstName,customerUrl,aiSummary=""}){
 const name=String(firstName||"").split(/\s+/)[0].replace(/[^\p{L}'-]/gu,"").slice(0,50)||"there";
 const intro="Hi "+name+",\n\nThank you for the opportunity to help with your energy plans. I've prepared an OpenSolar proposal for your review.";
 const summary=String(aiSummary||"").trim().slice(0,1200);
 return [intro,summary,proposalEmailTail(customerUrl)].filter(Boolean).join("\n\n");
}
export function validatedAiSummary(text,source){
 if(typeof text!=="string"||!text.trim())return null;
 let v=text.trim().slice(0,1300);
 if(/[<>\u0000-\u001f]/.test(v.replace(/\n/g,"")))return null;
 // Every price, capacity or claimed saving in model-authored prose must literally
 // appear in the source; otherwise drop the entire AI paragraph rather than invent facts.
 const claims=v.match(/(?:\$\s?\d[\d,.]*|\b\d+(?:\.\d+)?\s?(?:kW|kWh|%|years?)\b)/gi)||[];
 const compact=String(source||"").replace(/\s+/g,"").toLowerCase();
 if(claims.some(claim=>!compact.includes(claim.replace(/\s+/g,"").toLowerCase())))return null;
 if(/guarantee(?:d|s)?\s+(?:savings|returns)|free (?:battery|solar)|government approved/i.test(v))return null;
 if(/(?:https?:\/\/|www\.)/i.test(v))return null; // Only owner-supplied verified OpenSolar URLs may be linked.
 return v;
}
export function lifecycleStage(record){
 if(!record)return "not_uploaded";
 if(record.class_a_status==="issue_reported")return "class_a_issue";
 if(record.class_a_status==="no_issue_reported")return "post_contract_follow_up";
 if(record.accepted_at)return "class_a_check";
 if(record.send_status==="accepted_by_lark")return "customer_discussion";
 if(record.send_status==="sending"||record.send_status==="uncertain")return "send_uncertain";
 if(record.email_subject&&record.email_body)return "review_email";
 return "prepare_email";
}
