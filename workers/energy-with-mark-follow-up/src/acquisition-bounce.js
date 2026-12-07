// Lark delivery-failure intake. A provider-accepted send is NOT proof that
// the recipient received it. A bounce affects only the EXACT matched address.
// Never authorise another send, pause a campaign or change warm-up limits.
const PROVIDER_SENDERS=new Set(["mailer-daemon@larksuite.com","postmaster@larksuite.com"]);
const address=x=>String(x||"").trim().toLowerCase();
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const shaSafe=x=>String(x||"").trim().slice(0,300);
// A transport-level 4xx is not proof of a bad recipient address. In
// particular, 421 4.3.2 is a receiving-server capacity deferral, whereas
// 450 4.7.1 "due to complaints" needs a reputation review, not retries.
export function classifyLarkDeliveryFailure(reason,diagnostic){
 const signal=(String(reason||"")+" "+String(diagnostic||"")).replace(/\s+/g," ").toLowerCase();
 const code=/\b([245]\d\d)\s+([245]\.\d\.\d)\b/.exec(signal);
 const smtpCode=code?code[1]+" "+code[2]:null;
 if(/\bcomplaints?\b|\bspam complaints?\b|\breputation\b/.test(signal))
  return {disposition:"reputation_hold",smtp_code:smtpCode,retry_after_hours:null};
 if(code?.[1]?.startsWith("4"))
  return {disposition:"temporary",smtp_code:smtpCode,retry_after_hours:24};
 if(code?.[1]?.startsWith("5")){
  if(/\bpolicy\b|\bspam\b|\bblacklist\b|\bblocked\b/.test(signal))
   return {disposition:"reputation_hold",smtp_code:smtpCode,retry_after_hours:null};
  return {disposition:"permanent",smtp_code:smtpCode,retry_after_hours:null};
 }
 if(/recipient domain name resolution is abnormal|domain name doesn.t exist|user unknown|recipient address invalid|mailbox does not exist|no such user/.test(signal))
  return {disposition:"permanent",smtp_code:smtpCode,retry_after_hours:null};
 return {disposition:"unclassified",smtp_code:smtpCode,retry_after_hours:null};
}

export function identifyLarkBounce(message,body){
 const sender=address(message?.head_from?.mail_address);
 if(!PROVIDER_SENDERS.has(sender))return null;
 const text=String(body||"").slice(0,12000);
 // The explicit Lark failure header, not a quoted original marketing message.
 const header=/Failed to send\s+["“']([^\r\n]{6,180}?)["”']\s+to the following recipients\s*:/i.exec(text);
 if(!header)return {is_notice:true,valid:false};
 const headerEnd=(header.index||0)+header[0].length;
 const detail=text.slice(headerEnd,headerEnd+3500).split(/\bAdministrator diagnostic information\b/i)[0];
 const diagnostic=String(text.split(/\bAdministrator diagnostic information\b/i)[1]||"").replace(/\s+/g," ").trim().slice(0,1500);
 const recipients=[...new Set([...detail.matchAll(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi)]
   .map(x=>address(x[0])).filter(x=>emailPattern.test(x)))];
 const reasonMatch=/\bReason\s*:?\s*([^\r\n]{5,200}?)(?=\s+Solution\b|\s+Administrator\b|\r?\n|$)/i.exec(detail);
 const reason=reasonMatch?.[1]?.trim()||"";
 const failure=classifyLarkDeliveryFailure(reason,diagnostic);
 if(recipients.length<1||recipients.length>5||!reason)return {is_notice:true,valid:false};
 return {is_notice:true,valid:true,subject:header[1].trim(),recipients,reason:reason.slice(0,200),diagnostic,failure};
}

export async function processAcquisitionBounce(env,message,receivedAt,body){
 const parsed=identifyLarkBounce(message,body);
 if(!parsed)return {checked:false,matched:0,recorded:0,suppressed:0};
 if(!parsed.valid||!env?.DB)return {checked:true,matched:0,recorded:0,suppressed:0,unmatched:true};
 const timestamp=Date.parse(receivedAt||"");
 if(!Number.isFinite(timestamp))return {checked:true,matched:0,recorded:0,suppressed:0,unmatched:true};
 const db=env.DB,received=new Date(timestamp).toISOString();
 const results={checked:true,matched:0,recorded:0,reclassified:0,deferred_recorded:0,reputation_recorded:0,unclassified_recorded:0,suppressed:0,unmatched:false};
 for(const email of parsed.recipients){
  // Exact recipient+subject+provider send evidence, bounded to 35 days.
  // Multiple matching sends are ambiguous and must NOT be silently suppressed.
  const matches=await db.prepare(`SELECT p.id AS prospect_id,p.campaign_id,
       d.provider_message_id,d.sent_at
     FROM acquisition_prospects p
     JOIN acquisition_outreach_deliveries d ON d.prospect_id=p.id
     JOIN acquisition_outreach_drafts draft ON draft.id=d.draft_id
     WHERE lower(p.contact_email)=? AND lower(draft.subject)=?
       AND d.status='sent' AND d.provider='lark_mail'
       AND d.provider_message_id IS NOT NULL
       AND datetime(d.sent_at)>=datetime(?,'-35 days')
       AND datetime(d.sent_at)<=datetime(?,'+5 minutes')
     ORDER BY datetime(d.sent_at) DESC LIMIT 2`)
    .bind(email,parsed.subject.toLowerCase(),received,received).all();
  if(matches?.results?.length!==1){results.unmatched=true;continue;}
  const match=matches.results[0];
  if(!match?.provider_message_id||!match?.prospect_id) {results.unmatched=true;continue;}
  results.matched++;
  const idempotencyKey="bounce:lark:"+match.provider_message_id;
  const disposition=parsed.failure.disposition;
  const hardBounce=disposition==="permanent";
  const eventType=hardBounce?"bounce":"provider_blocked";
  const retryNotBefore=parsed.failure.retry_after_hours===null?null:
    new Date(timestamp+parsed.failure.retry_after_hours*3600000).toISOString();
  const details=JSON.stringify({provider:"lark_mail",provider_accepted:true,
   recipient_delivery:hardBounce?"bounced":disposition==="temporary"?"temporarily_failed":"delivery_unconfirmed",
   disposition,recipient:email,reason:parsed.reason,diagnostic:parsed.diagnostic,
   smtp_code:parsed.failure.smtp_code,
   from_lark_notice_id:String(message.message_id||"").slice(0,256),
   lark_sent_message_id:match.provider_message_id,
   send_at:match.sent_at,received_at:received,
   retry_not_before:retryNotBefore,
   // A final Lark failure notice does not establish whether Lark already
   // retried upstream or whether a later delivery confirmation will appear.
   // Never blindly re-send a provider-accepted message.
   automatic_retry_permitted:false,
   retry_policy:hardBounce?"none":disposition==="temporary"?"verify_provider_recovery_and_delivery_before_retry":"owner_review_required"});
  const noticeReference=String(message.message_id||"").slice(0,240);
  const prior=await db.prepare(`SELECT id,prospect_id,campaign_id,event_type,
      evidence_class,source_reference,details_json,created_by
    FROM acquisition_events WHERE idempotency_key=?`)
    .bind(idempotencyKey).first();
  let inserted=0,reclassified=0;
  if(!prior){
   const added=await db.prepare(`INSERT OR IGNORE INTO acquisition_events
     (id,prospect_id,campaign_id,event_type,evidence_class,source_reference,
      details_json,idempotency_key,created_by,occurred_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(),match.prospect_id,match.campaign_id,eventType,
      "provider_confirmed",noticeReference,details,idempotencyKey,
      "scheduled-lark-bounce",received).run();
   inserted=Number(added?.meta?.changes||0);
  }else{
   let priorDetails;
   try{priorDetails=JSON.parse(String(prior.details_json||""));}catch{}
   // Repair only the exact legacy event written by this Lark notice, and only
   // when its stored record lacks a disposition. Owner-reported evidence,
   // opt-outs and explicit permanent classifications are never rewritten.
   const exactLegacy=prior.prospect_id===match.prospect_id&&
    prior.campaign_id===match.campaign_id&&prior.event_type==="bounce"&&
    prior.evidence_class==="provider_confirmed"&&
    prior.source_reference===noticeReference&&
    prior.created_by==="scheduled-lark-bounce"&&
    priorDetails?.provider==="lark_mail"&&!priorDetails?.disposition;
   if(exactLegacy){
    const revised=await db.prepare(`UPDATE acquisition_events
      SET event_type=?,details_json=?,occurred_at=?
      WHERE id=? AND prospect_id=? AND campaign_id=? AND idempotency_key=?
        AND event_type=? AND evidence_class=? AND source_reference=?
        AND created_by=? AND details_json=?`)
     .bind(eventType,details,received,prior.id,match.prospect_id,
      match.campaign_id,idempotencyKey,prior.event_type,prior.evidence_class,
      noticeReference,prior.created_by,prior.details_json).run();
    reclassified=Number(revised?.meta?.changes||0);
   }
  }
  if(hardBounce)results.recorded+=inserted;
  else if(disposition==="temporary")results.deferred_recorded+=inserted;
  else if(disposition==="reputation_hold")results.reputation_recorded+=inserted;
  else results.unclassified_recorded+=inserted;
  results.reclassified+=reclassified;
  if(hardBounce){
   // Only an explicit permanent failure may disqualify this exact address.
   // Do not change any other prospect or the parent campaign.
   const suppress=await db.prepare(`UPDATE acquisition_prospects
       SET contact_suppressed=1,status='disqualified',updated_at=CURRENT_TIMESTAMP
       WHERE id=? AND lower(contact_email)=?
         AND (contact_suppressed<>1 OR status<>'disqualified')
         AND EXISTS (SELECT 1 FROM acquisition_events e
           WHERE e.prospect_id=acquisition_prospects.id
             AND e.event_type='bounce' AND e.idempotency_key=?)`)
    .bind(match.prospect_id,email,idempotencyKey).run();
   results.suppressed+=Number(suppress?.meta?.changes||0);
  }
  // Any failed delivery must not start a follow-up sequence. A later
  // controlled retry requires new evidence, fresh eligibility and an
  // independently authorised send. This intake never sends mail.
  await db.prepare(`UPDATE acquisition_outreach_drafts SET status='held'
    WHERE prospect_id=? AND status='review_ready'
      AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries x
        WHERE x.draft_id=acquisition_outreach_drafts.id
          AND x.status IN ('sent','sending','uncertain'))`).bind(match.prospect_id).run();
  // Store the delivery notice for CRM traceability without importing its
  // quoted original email body or treating it as a prospect reply.
  await db.prepare(`INSERT OR IGNORE INTO lark_mail_messages
    (message_id,thread_id,folder_id,subject,from_email,from_name,to_json,received_at,
     body_text,attachments_json,person_id,enquiry_id,synced_at)
    VALUES (?,?,'INBOX',?,?,?,?,?,?, '[]',NULL,NULL,?)`)
   .bind(String(message.message_id||"").slice(0,256),message.thread_id??null,
     shaSafe(message.subject||"Delivery failed: "+parsed.subject),
     address(message.head_from.mail_address),
     "Lark delivery failure",JSON.stringify([{mail_address:email}]),received,
     (hardBounce?"Delivery failure: ":"Delivery "+disposition+": ")+parsed.reason+(parsed.failure.smtp_code?" ("+parsed.failure.smtp_code+")":""), new Date().toISOString()).run();
 }
 return results;
}
