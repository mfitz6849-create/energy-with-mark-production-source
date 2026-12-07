// Bounded Inbox reconciliation via read-only TLS IMAP. Independent of Lark API
 // quota, but not authorised to send mail or modify customer enquiries.
 import {readLarkImapInbox} from "./lark-imap-inbox.mjs";
 import {parseInboundMime} from "./imap-inbound-mime.mjs";
 import {processAcquisitionInboxMessage} from "./acquisition-inbox.js";
 import {processSmtpDeliveryNotice,parseSmtpDeliveryNotice} from "./smtp-inbound-bounce.mjs";
 import {identifyLarkBounce,processAcquisitionBounce} from "./acquisition-bounce.js";

 const CURSOR="IMAP:INBOX",HOLD_PREFIX="IMAP:HOLD:",AUDIT_PREFIX="IMAP:PROCESSED:";
 const LEGACY_NOTICE_HOLD="review:imap_delivery_notice_requires_review";
 const LEGACY_NOTICE_ATTEMPTED=LEGACY_NOTICE_HOLD+":legacy_native_v1_attempted";
 // Only deterministic message-level parsing and unmatched delivery notices
 // can be quarantined. Infrastructure, D1 and unknown failures block progress.
 const MESSAGE_REVIEW_CODES=new Set([
  "imap_headers_unreadable","imap_bad_header_fold","imap_bad_header",
  "imap_duplicate_identity_header","imap_sender_ambiguous",
  "imap_mime_invalid_size","imap_mime_no_readable_text",
  "imap_mime_blank_body","imap_mime_oversize",
  "imap_invalid_base64","imap_unsupported_charset",
  "imap_unsupported_transfer_encoding","imap_multipart_boundary_missing",
  "imap_multipart_invalid","imap_delivery_notice_requires_review"
 ]);
 function reviewReason(error){
  const code=String(error?.message||"");
  return MESSAGE_REVIEW_CODES.has(code)?"review:"+code:null;
 }
 function allowProviderNativeNotice(smtpNotice,message){
  if(!smtpNotice?.checked||smtpNotice.matched||smtpNotice.reason!=="original_identity_missing")return false;
  const body=String(message?.body||"");
  if(body.length>20000||/<ewm\.[^>\r\n]{1,200}@energywithmark\.com\.au>/i.test(body))return false;
  const native=identifyLarkBounce(message,body);
  return native?.valid===true && native.recipients.length===1 && native.failure.disposition!=="unclassified";
 }
 function stateOf(value){
  if(!value)return null;
  const match=/^([1-9]\d*):(\d+)$/.exec(String(value));
  if(!match||!Number.isSafeInteger(+match[1])||!Number.isSafeInteger(+match[2]))
   throw Error("imap_state_corrupt");
  return {uidvalidity:match[1],lastUid:+match[2]};
 }
 function classifyIntent(body){
  const visible=String(body||"").split(/\r?\n\s*(?:On .{1,240}\bwrote:|[-_]{2,}\s*Original Message\s*[-_]{2,}|From:\s+[^\n]+|>)/i)[0]
   .replace(/\s+/g," ").trim().slice(0,700);
  if(/\b(?:stop contacting me|do not contact me|don't contact me|no further contact|leave me alone|remove me from your contacts)\b/i.test(visible))
   return "do_not_contact";
  if(/\b(?:please unsubscribe(?: me)?|unsubscribe me|remove me from (?:your )?(?:mailing list|newsletter|marketing emails?))\b/i.test(visible)||
    /^unsubscribe[.! ]*$/i.test(visible))return "marketing_unsubscribe";
  return "none";
 }
 function safeCode(error){
  const m=String(error?.message||"");
  return /^[a-z0-9_]{3,80}$/.test(m)?m:"imap_reconciliation_failed";
 }
 async function writeCursor(db,uidvalidity,uid,complete){
  const state=uidvalidity+":"+uid;
  await db.prepare(`INSERT INTO lark_mail_folder_sync_state
    (folder_id,page_token,backfill_complete,updated_at)
    VALUES (?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(folder_id) DO UPDATE SET page_token=excluded.page_token,
      backfill_complete=excluded.backfill_complete,updated_at=CURRENT_TIMESTAMP`)
   .bind(CURSOR,state,complete?1:0).run();
 }
 // A large message may contain opt-outs, delivery failures or customer mail.
 // Never silently drop it, change mailbox state or certify Inbox readiness.
 async function holdUnresolved(db,uidvalidity,uid,reason){
  if(!Number.isSafeInteger(uid)||uid<1||!/^\d+$/.test(String(uidvalidity))||
     !/^(?:oversize:\d+|missing_internaldate|review:imap_[a-z_]{3,70})$/.test(String(reason)))
   throw Error("imap_invalid_hold_evidence");
  const key=HOLD_PREFIX+uidvalidity+":"+uid;
  await db.prepare(`INSERT OR IGNORE INTO lark_mail_folder_sync_state
    (folder_id,page_token,backfill_complete,updated_at)
    VALUES (?, ?, 0, CURRENT_TIMESTAMP)`)
   .bind(key,reason).run();
 }
 // Never re-read large attachments. Review at most three missing-date
 // messages per run, and no individual UID more often than every 30 minutes.
 async function pendingDateReview(db,last,now){
  if(!last)return [];
  const rows=await db.prepare(`SELECT folder_id,page_token FROM lark_mail_folder_sync_state
    WHERE folder_id LIKE 'IMAP:HOLD:%' AND page_token IN ('missing_internaldate',?)
      AND backfill_complete=0 AND datetime(updated_at)<=datetime(?,'-30 minutes')
    ORDER BY updated_at LIMIT 12`).bind(LEGACY_NOTICE_HOLD,now.toISOString()).all();
  const selected=[];
  for(const row of rows.results||[]){
   const match=/^IMAP:HOLD:(\d+):(\d+)$/.exec(String(row.folder_id));
   if(!match||match[1]!==String(last.uidvalidity))continue;
   const uid=Number(match[2]);
   if(Number.isSafeInteger(uid)&&uid>0&&uid<=last.lastUid){
    const notice=row.page_token===LEGACY_NOTICE_HOLD;
    // At most one versioned legacy delivery-notice retry per run.
    if(notice&&selected.some(x=>x.notice))continue;
    selected.push({folderId:row.folder_id,uid,token:row.page_token,notice});
    if(selected.length===3)break;
   }
  }
  return selected;
 }

 // Prioritise older oversized messages for bounded header-only inspection.
 // No attachment or body is requested and the D1 hold stays unresolved even
 // after a successful header classification. Unattempted rows stay intact.
 async function pendingOversizeHeaderReview(db,last,now){
  if(!last)return [];
  const rows=await db.prepare(`SELECT folder_id,page_token FROM lark_mail_folder_sync_state
   WHERE folder_id LIKE 'IMAP:HOLD:%' AND page_token LIKE 'oversize:%'
    AND page_token NOT LIKE '%:header_%'
    AND backfill_complete=0 AND datetime(updated_at)<=datetime(?,'-30 minutes')
   ORDER BY updated_at LIMIT 12`).bind(now.toISOString()).all();
  const selected=[];
  for(const row of rows.results||[]){
   const match=/^IMAP:HOLD:(\d+):(\d+)$/.exec(String(row.folder_id));
   if(!match||match[1]!==String(last.uidvalidity))continue;
   const uid=Number(match[2]);
   if(Number.isSafeInteger(uid)&&uid>0&&uid<=last.lastUid&&
     /^oversize:\d+$/.test(String(row.page_token))){
    selected.push({folderId:row.folder_id,uid,original:row.page_token});
    if(selected.length===3)break;
   }
  }
  return selected;
 }

 // Recovery uses only pre-triaged holds and at most one MIME message per Cron.
 // One bounded retry of pre-v2 body-unavailable evidence after the MIME parser repair.
 // Any v2 failure retains the hold with an explicit version marker; never retry it automatically.
 async function pendingSelectiveBodyRecovery(db,last,now){
  if(!last)return null;
  const rows=await db.prepare(`SELECT folder_id,page_token FROM lark_mail_folder_sync_state
   WHERE folder_id LIKE 'IMAP:HOLD:%' AND backfill_complete=0
    AND page_token LIKE 'oversize:%:header_triaged_%'
    AND (page_token LIKE '%:header_triaged_other' OR page_token LIKE '%:header_triaged_possible_optout'
      OR page_token LIKE '%:header_triaged_possible_bounce' OR page_token LIKE '%:body_unavailable')
    AND datetime(updated_at)<=datetime(?,'-30 minutes')
   ORDER BY CASE WHEN page_token LIKE '%:header_triaged_possible_optout%' THEN 0
    WHEN page_token LIKE '%:header_triaged_possible_bounce%' THEN 1 ELSE 2 END,updated_at
   LIMIT 12`).bind(now.toISOString()).all();
  for(const row of rows.results||[]){
   const match=/^IMAP:HOLD:(\d+):(\d+)$/.exec(String(row.folder_id));
   const token=String(row.page_token||"");
   if(!match||match[1]!==String(last.uidvalidity)||
     !/^oversize:\d+:header_triaged_(?:possible_optout|possible_bounce|other)(?::body_unavailable)?$/.test(token))
    continue;
   const uid=Number(match[2]);
   if(Number.isSafeInteger(uid)&&uid>0&&uid<=last.lastUid)
    return {uid,folderId:row.folder_id,token};
  }
  return null;
 }
 async function unresolvedHolds(db){
  return Boolean(await db.prepare(`SELECT 1 AS held FROM lark_mail_folder_sync_state
    WHERE folder_id LIKE 'IMAP:HOLD:%' AND backfill_complete=0 LIMIT 1`).bind().first());
 }
 async function saveInboxSnippet(env,message,result){
  if(!(result?.matched>0))return;
  const from=message.head_from.mail_address;
  const safeBody=String(message.body||"").slice(0,1500);
  await env.DB.prepare(`INSERT OR IGNORE INTO lark_mail_messages
   (message_id,thread_id,folder_id,subject,from_email,from_name,to_json,
    received_at,body_text,attachments_json,person_id,enquiry_id,synced_at)
   VALUES (?,NULL,'INBOX',?,?,'','[]',?,?,'[]',NULL,NULL,?)`)
  .bind(message.message_id,String(message.subject||"").slice(0,300),
   from,message.receivedAt,safeBody,new Date().toISOString()).run();
 }
 // Returns readiness only if all recent Inbox UIDs were reconciled with no
 // unclassified delivery notice or unreadable message. No outbound calls.
 export async function runImapInboundReconciliation(env,{connect,now=new Date()}={}){
  if(env?.EWM_IMAP_INBOUND_ENABLED!=="true")
   return {status:"disabled",ready:false,processed:0};
  if(!env?.DB?.prepare||!env?.EWM_LARK_MAIL_CLIENT_PASSWORD)
   return {status:"unavailable",ready:false,processed:0};
  if(typeof connect!=="function")return {status:"connector_unavailable",ready:false,processed:0};
  const previous=await env.DB.prepare(
   "SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id=? LIMIT 1").bind(CURSOR).first();
  const last=stateOf(previous?.page_token);
  const reviews=await pendingDateReview(env.DB,last,now);
  const oversized=await pendingOversizeHeaderReview(env.DB,last,now);
  const selective=await pendingSelectiveBodyRecovery(env.DB,last,now);
  const batch=await readLarkImapInbox({connect,password:env.EWM_LARK_MAIL_CLIENT_PASSWORD,
   checkpoint:last,now,reviewUids:reviews.map(item=>item.uid),
   oversizeReviewUids:oversized.map(item=>item.uid),
   oversizeContentUid:selective?.uid??null});
  let processed=0,replies=0,bounces=0,held=0,recovered=0,uid=last?.lastUid||0;
  async function reconcileReadable(item,auditKey=null,deliveryNoticeOnly=false){
   const msg=await parseInboundMime(item.raw,item.receivedAt);
   if(auditKey){
    const prior=await env.DB.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id=?").bind(auditKey).first();
    if(prior){
     const value=JSON.parse(prior.page_token);
     if(value.message_id!==msg.message_id)throw Error("imap_audit_identity_conflict");
     if(deliveryNoticeOnly&&value.disposition!=="delivery_notice_reconciled")
      throw Error("imap_delivery_notice_requires_review");
     return;
    }
   }
   let disposition="delivery_notice_reconciled";
   // A historical delivery hold must not be reclassified as ordinary mail
   // simply because a new parser returned different content.
   if(deliveryNoticeOnly&&!parseSmtpDeliveryNotice(msg).checked&&!identifyLarkBounce(msg,msg.body)?.is_notice)
    throw Error("imap_delivery_notice_requires_review");
   const smtpNotice=await processSmtpDeliveryNotice(env,msg,item.receivedAt);
   if(smtpNotice.checked&&!allowProviderNativeNotice(smtpNotice,msg)){
    if(!smtpNotice.matched)throw Error("imap_delivery_notice_requires_review");
    bounces+=smtpNotice.new_events||0;
   }else{
    const larkNotice=identifyLarkBounce(msg,msg.body);
    if(larkNotice?.is_notice){
     const outcome=await processAcquisitionBounce(env,msg,item.receivedAt,msg.body);
     if(outcome.unmatched||!outcome.matched)throw Error("imap_delivery_notice_requires_review");
     bounces+=Number(outcome.recorded||0)+Number(outcome.deferred_recorded||0)+
      Number(outcome.reputation_recorded||0);
    }else if(!msg.auto_submitted){
     const reply=await processAcquisitionInboxMessage(env,msg,item.receivedAt,msg.body,
      classifyIntent(msg.body));
     replies+=Number(reply.new_events||0);
     await saveInboxSnippet(env,msg,reply);
     disposition=reply.matched>0?"crm_inbound_matched":"no_acquisition_match";
    }else{
     disposition="auto_submitted_excluded";
    }
   }
   if(auditKey){
    const evidence=JSON.stringify({message_id:msg.message_id,disposition,received_at:item.receivedAt,
      evidence_source:"scheduled_imap_reconciliation"});
    const written=await env.DB.prepare(`INSERT OR IGNORE INTO lark_mail_folder_sync_state
      (folder_id,page_token,backfill_complete,updated_at) VALUES (?,?,1,CURRENT_TIMESTAMP)`)
     .bind(auditKey,evidence).run();
    if(written?.meta?.changes!==1){
     const prior=await env.DB.prepare("SELECT page_token FROM lark_mail_folder_sync_state WHERE folder_id=?").bind(auditKey).first();
     if(prior?.page_token!==evidence)throw Error("imap_audit_identity_conflict");
    }
   }
  }
  for(const item of batch.messages){
   if(item.oversize===true||item.unreadable===true){
    const reason=item.oversize===true?"oversize:"+item.sizeBytes:item.reason;
    await holdUnresolved(env.DB,batch.uidvalidity,item.uid,reason);
    uid=item.uid;processed++;held++;
    await writeCursor(env.DB,batch.uidvalidity,uid,false);
    continue;
   }
   try{await reconcileReadable(item,AUDIT_PREFIX+batch.uidvalidity+':'+item.uid);}
   catch(error){
    const reason=reviewReason(error);
    if(!reason)throw error; // Never bypass database or infrastructure faults.
    // Retain potentially important opt-outs, bounce evidence or customer mail
    // in the original mailbox and unresolved D1 hold ledger. No sends allowed.
    await holdUnresolved(env.DB,batch.uidvalidity,item.uid,reason);
    held++;
   }
   uid=item.uid;processed++;
   // Advance only after CRM reconciliation or a durable unresolved hold.
   await writeCursor(env.DB,batch.uidvalidity,uid,false);
  }
  for(const review of reviews){
   const item=(batch.reviewMessages||[]).find(value=>value.uid===review.uid);
   if(review.notice){
    // Use the existing read-only, size-bounded UID fetch. Preserve the
    // unresolved hold on any deterministic failure; no automatic repeat.
    let reconciled=false,attempted=Boolean(item)||(batch.reviewFailures||[]).includes(review.uid);
    if(item&&item.oversize!==true&&item.unreadable!==true){
     try{
      await reconcileReadable(item,AUDIT_PREFIX+batch.uidvalidity+":"+review.uid,true);
      reconciled=true;
     }catch(error){
      if(!reviewReason(error))throw error;
     }
    }
    if(attempted){
     const changed=await env.DB.prepare(`UPDATE lark_mail_folder_sync_state
       SET page_token=?,backfill_complete=?,updated_at=CURRENT_TIMESTAMP
       WHERE folder_id=? AND page_token=? AND backfill_complete=0`)
      .bind(reconciled?"reconciled_legacy_notice":LEGACY_NOTICE_ATTEMPTED,reconciled?1:0,review.folderId,review.token).run();
     if(reconciled)recovered+=Number(changed?.meta?.changes||0);
    }
    continue;
   }
   if(!item){
    // A failed old-UID retry cannot roll back successfully fetched new mail.
    // The held message remains unresolved; future retries are throttled.
    if((batch.reviewFailures||[]).includes(review.uid)){
     await env.DB.prepare(`UPDATE lark_mail_folder_sync_state
      SET updated_at=CURRENT_TIMESTAMP
      WHERE folder_id=? AND backfill_complete=0`).bind(review.folderId).run();
    }
    continue;
   }
   if(item.oversize!==true&&item.unreadable!==true){
    // Reprocess with the SAME CRM idempotency rules. Resolve the hold only
    // after all CRM changes commit. Never alter the main Inbox cursor.
    await reconcileReadable(item);
    await env.DB.prepare(`UPDATE lark_mail_folder_sync_state
      SET page_token='reconciled',backfill_complete=1,updated_at=CURRENT_TIMESTAMP
      WHERE folder_id=? AND page_token='missing_internaldate' AND backfill_complete=0`)
      .bind(review.folderId).run();
    recovered++;
   }else{
    // Do not hammer Lark with a permanently missing server timestamp.
    await env.DB.prepare(`UPDATE lark_mail_folder_sync_state
      SET updated_at=CURRENT_TIMESTAMP
      WHERE folder_id=? AND backfill_complete=0`).bind(review.folderId).run();
   }
  }
  // Header-only classification is never treated as reply, opt-out or bounce
  // reconciliation. Preserve the hold, with a privacy-safe priority marker.
  const categories=new Map((batch.oversizedHeaderReviews||[]).map(x=>[x.uid,x.category]));
  const failures=new Set(batch.oversizedHeaderFailures||[]);
  let oversizedTriaged=0;
  for(const item of oversized){
   const category=categories.get(item.uid);
   if(!["possible_bounce","possible_optout","other"].includes(category)&&!failures.has(item.uid))continue;
   const suffix=category?"header_triaged_"+category:"header_unavailable";
   const changed=await env.DB.prepare(`UPDATE lark_mail_folder_sync_state
     SET page_token=?,updated_at=CURRENT_TIMESTAMP WHERE folder_id=?
      AND page_token=? AND backfill_complete=0`)
    .bind(item.original+":"+suffix,item.folderId,item.original).run();
   oversizedTriaged+=Number(changed?.meta?.changes||0);
  }
  let selectivelyRecovered=0,selectiveUnavailable=0;
  if(selective&&(batch.oversizeRecoveryFailed===true||
      batch.oversizeRecovered?.uid===selective.uid)){
   let reconciled=false;
   if(batch.oversizeRecovered?.uid===selective.uid){
    try{
     await reconcileReadable(batch.oversizeRecovered,AUDIT_PREFIX+batch.uidvalidity+":"+selective.uid);
     // Idempotency-safe CRM effects MUST finish before clearing the original
     // unresolved oversized hold. A partial/unknown parser failure never clears.
     const changed=await env.DB.prepare(`UPDATE lark_mail_folder_sync_state
       SET page_token='reconciled_oversize',backfill_complete=1,updated_at=CURRENT_TIMESTAMP
       WHERE folder_id=? AND page_token=? AND backfill_complete=0`)
      .bind(selective.folderId,selective.token).run();
     selectivelyRecovered+=Number(changed?.meta?.changes||0);
     reconciled=true;
    }catch(error){
     if(!reviewReason(error))throw error;
    }
   }
   if(!reconciled){
    // Permanently retain the hold for human review if a MIME layout, section,
    // delivery notice or sender cannot be reconciled with confidence.
    const changed=await env.DB.prepare(`UPDATE lark_mail_folder_sync_state
      SET page_token=?,updated_at=CURRENT_TIMESTAMP
      WHERE folder_id=? AND page_token=? AND backfill_complete=0`)
     .bind(selective.token.replace(/:body_unavailable$/,'')+':body_unavailable:mime_v2_attempted',selective.folderId,selective.token).run();
    selectiveUnavailable+=Number(changed?.meta?.changes||0);
   }
  }
  const pendingReview=await unresolvedHolds(env.DB);
  const ready=batch.remaining===0&&!pendingReview;
  await env.DB.prepare(`INSERT INTO lark_mail_folder_sync_state
    (folder_id,page_token,backfill_complete,updated_at) VALUES ('IMAP:INVENTORY:INBOX',?,0,CURRENT_TIMESTAMP)
    ON CONFLICT(folder_id) DO UPDATE SET page_token=excluded.page_token,updated_at=excluded.updated_at
    WHERE excluded.page_token IS NOT lark_mail_folder_sync_state.page_token
      AND json_extract(excluded.page_token,'$.sampled_at')>=json_extract(lark_mail_folder_sync_state.page_token,'$.sampled_at')`)
   .bind(JSON.stringify(batch.inventory)).run();
  await writeCursor(env.DB,batch.uidvalidity,uid,ready);
  return {status:ready?"reconciled":batch.remaining>0?"backlog_in_progress":"oversize_holds_pending",
   ready,processed,replies,bounces,held,recovered,oversized_triaged:oversizedTriaged,
   oversized_recovered:selectivelyRecovered,oversized_unavailable:selectiveUnavailable,
   pending_review:pendingReview,
   remaining:batch.remaining,checkedAt:batch.checkedAt,lookback_days:35};
 }
 export function imapSafeFailure(error){
  return {status:safeCode(error),ready:false,processed:0};
 }
