// SMTP delivery status: only a uniquely matched RFC Message-ID and recipient
 // can change a prospect. Unknown/ambiguous notices block the inbound cursor.
 import {classifyLarkDeliveryFailure} from "./acquisition-bounce.js";
 const noticeSender=/^(?:mailer-daemon|postmaster)@(?:larksuite\.com|energywithmark\.com\.au)$/i;
 const suspectedSender=/^(?:mailer-daemon|postmaster)@/i;
 const address=/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
 const rfcId=/^<ewm\.[0-9a-f]{32}@energywithmark\.com\.au>$/;
 export function parseSmtpDeliveryNotice(message){
  const from=String(message?.head_from?.mail_address||"").toLowerCase();
  const subject=String(message?.subject||"").trim();
  const body=String(message?.body||"").slice(0,20000);
  const possible=/\b(?:undeliverable|delivery (?:failed|failure|status notification)|returned mail|mail delivery failed)\b/i.test(subject)||
   /(?:^|\n)\s*(?:Final-Recipient|Diagnostic-Code):/i.test(body);
  if(!suspectedSender.test(from)||!possible)return {checked:false};
  if(!noticeSender.test(from))return {checked:true,matched:false,reason:"sender_unverified"};
  const recipient=/\bFinal-Recipient:\s*rfc822\s*;\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i.exec(body)?.[1]?.toLowerCase();
  // An original Message-ID is often included in delivery-status attachments or
  // appended original headers. We only trust OUR generated RFC identity.
  const original=/\b(?:Original-Message-ID|Message-ID)\s*:\s*(<ewm\.[0-9a-f]{32}@energywithmark\.com\.au>)/i.exec(body)?.[1];
  const diagnostic=/\bDiagnostic-Code:\s*(?:smtp\s*;\s*)?([^\r\n]{5,500})/i.exec(body)?.[1]||"";
  const dsn=/\bStatus:\s*([245]\.\d{1,3}\.\d{1,3})/i.exec(body)?.[1];
  if(!recipient||!address.test(recipient)||!original||!rfcId.test(original))
   return {checked:true,matched:false,reason:"original_identity_missing"};
  if(!diagnostic&&!dsn)return {checked:true,matched:false,reason:"diagnostic_missing"};
  const failure=classifyLarkDeliveryFailure(dsn||"",diagnostic);
  if(failure.disposition==="unclassified")return {checked:true,matched:false,reason:"delivery_classification_unverified"};
  return {checked:true,matched:true,recipient,rfcId:original,diagnostic:diagnostic.slice(0,400),failure};
 }
 export async function processSmtpDeliveryNotice(env,message,receivedAt){
  const parsed=parseSmtpDeliveryNotice(message);
  if(!parsed.checked||!parsed.matched)return parsed;
  const results=await env.DB.prepare(`SELECT p.id AS prospect_id,p.campaign_id,d.draft_id,
     d.sent_at,e.details_json
    FROM acquisition_prospects p
    JOIN acquisition_outreach_deliveries d ON d.prospect_id=p.id
    JOIN acquisition_events e ON e.idempotency_key='acq-sent:'||d.draft_id
    WHERE lower(p.contact_email)=? AND d.status='sent' AND d.provider='lark_mail'
      AND d.provider_message_id IS NULL AND d.sent_at IS NOT NULL
      AND datetime(d.sent_at)>=datetime(?,'-35 days')
      AND datetime(d.sent_at)<=datetime(?,'+5 minutes')
    ORDER BY d.sent_at DESC LIMIT 10`)
   .bind(parsed.recipient,receivedAt,receivedAt).all();
  const matches=(results.results||[]).filter(r=>{
   try{const v=JSON.parse(r.details_json);return v.provider==="lark_smtp"&&v.rfc_message_id===parsed.rfcId;}
   catch{return false;}
  });
  if(matches.length!==1)return {checked:true,matched:false,reason:"original_send_unmatched"};
  const match=matches[0];
  const hard=parsed.failure.disposition==="permanent";
  const eventType=hard?"bounce":"provider_blocked";
  const idKey="smtp-dsn:"+match.prospect_id+":"+message.message_id;
  const details=JSON.stringify({provider:"lark_smtp",transport:"smtp",
   rfc_message_id:parsed.rfcId,recipient:parsed.recipient,
   disposition:parsed.failure.disposition,smtp_code:parsed.failure.smtp_code,
   received_at:receivedAt,automatic_retry_permitted:false,
   source_message_id:message.message_id,recipient_delivery:hard?"bounced":"not_confirmed"});
  const write=await env.DB.prepare(`INSERT OR IGNORE INTO acquisition_events
    (id,prospect_id,campaign_id,event_type,evidence_class,source_reference,
     details_json,idempotency_key,created_by,occurred_at)
    VALUES (?,?,?,?, 'provider_confirmed',?,?,?,'scheduled-imap-bounce',?)`)
   .bind(crypto.randomUUID(),match.prospect_id,match.campaign_id,eventType,
    message.message_id,details,idKey,receivedAt).run();
  await env.DB.prepare(`UPDATE acquisition_outreach_drafts SET status='held'
    WHERE prospect_id=? AND status='review_ready' AND
     NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries sent
      WHERE sent.draft_id=acquisition_outreach_drafts.id
       AND sent.status IN ('sent','sending','uncertain'))`)
   .bind(match.prospect_id).run();
  if(hard){
   await env.DB.prepare(`UPDATE acquisition_prospects
    SET contact_suppressed=1,status='disqualified',updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND lower(contact_email)=?
      AND EXISTS (SELECT 1 FROM acquisition_events WHERE idempotency_key=? AND event_type='bounce')`)
    .bind(match.prospect_id,parsed.recipient,idKey).run();
  }
  return {checked:true,matched:true,new_events:Number(write.meta?.changes||0),
   permanent:hard,disposition:parsed.failure.disposition};
 }
