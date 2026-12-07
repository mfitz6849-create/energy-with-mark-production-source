// Match a submitted website enquiry to one recent provider-accepted outreach
// address, without cookies, visitor identifiers or inferred marketing consent.
// An address match is NOT proof that the emailed individual clicked the link.
export async function recordOutreachConversion(db,{submissionId,email,interest,occurredAt}){
 if(!/^[0-9a-f-]{36}$/i.test(String(submissionId||""))||
  !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(email||"")))return false;
 const when=String(occurredAt||new Date().toISOString());
 const enquiry=await db.prepare("SELECT id,interest,email FROM enquiries WHERE submission_id=? LIMIT 1")
  .bind(submissionId).first();
 if(!enquiry||String(enquiry.email).toLowerCase()!==email.toLowerCase())return false;
 const matches=await db.prepare("SELECT p.id AS prospect_id,d.campaign_id "+
  "FROM acquisition_prospects p JOIN acquisition_outreach_deliveries d ON d.prospect_id=p.id "+
  "WHERE lower(p.contact_email)=lower(?) AND d.status='sent' "+
  "AND datetime(d.sent_at)>=datetime(?,'-30 days') AND datetime(d.sent_at)<=datetime(?) "+
  "GROUP BY p.id,d.campaign_id LIMIT 2").bind(email,when,when).all();
 if(matches.results?.length!==1)return false;
 const source=matches.results[0];
 const kind=enquiry.interest==="Free personal energy assessment"?"assessment_requested":"website_enquiry";
 const saved=await db.prepare("INSERT OR IGNORE INTO acquisition_message_conversions "+
  "(submission_id,enquiry_id,prospect_id,campaign_id,conversion_kind) VALUES (?,?,?,?,?)")
  .bind(submissionId,enquiry.id,source.prospect_id,source.campaign_id,kind).run();
 return Number(saved.meta?.changes||0)===1;
}
