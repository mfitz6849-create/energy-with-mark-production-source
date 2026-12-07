import { withApprovedEmailSignature } from "../../../functions/owner-signature.mjs";
import {melbourneDateKey} from "../../../functions/melbourne-time.mjs";
import { refreshNativeCalendar } from "../../../functions/production-calendar-engine.mjs";
import { section2SchemaStatus } from "./section2-schema-bootstrap.js";
import { nextAssessmentOwnerReviewAt } from "./assessment-owner-task.js";
import { processAcquisitionOutreach } from "./acquisition-outreach.js";
import {larkPollDue,quotaCheck} from "./lark-quota-policy.js";
import { runOwnerResearchSeed } from "./owner-research-seed.js";
import {runFirstSixConsentSeed,shouldRunFirstSixConsentSeed} from "./first-six-consent-seed.js";
import {runNativeAgents} from "./native-agents.js";
import {inspectNativeScheduleHealth} from "./native-schedule-steward.js";
import {prepareApprovedCampaignDrafts} from "./approved-campaign-drafts.js";
import {recoverReviewedClubsForGameOn} from "./gameon-club-recovery.js";
import {prepareFirstCampaignSamples} from "./first-campaign-samples.js";
import { processAcquisitionInboxMessage } from "./acquisition-inbox.js";
import { processAcquisitionBounce } from "./acquisition-bounce.js";
import {runImapInboundReconciliation,imapSafeFailure} from "./imap-inbound-reconcile.mjs";
import {runSmtpAuthProbe} from "./smtp-auth-probe.mjs";
import { isIsolatedPreviewWorker, isWorkerPreviewHost, verifiedWorkerPreviewDatabase } from "./preview-integrity.js";
import { runScheduledStudioHeldIntake } from "./studio-held-intake.js";
import {runFinishedPostIntake} from "./finished-post-intake.js";
import {runSocialScheduleEvidenceIntake} from "./social-schedule-evidence-intake.js";
import {runSocialProductionManager} from "./social-production-manager.js";
import {safeStageOutcome,stageFailed,saveHourlyWorkflowOutcomes} from "./operational-outcome-evidence.js";
import {processInternalTransferMessages} from "./internal-transfer.js";
import {reconcileHeldIntelligence} from "./intelligence-intake.js";
import {reconcileHeldHistoricalResearch} from "./historical-research-intake.js";
import {processChatGptOutreachMessages} from "./chatgpt-qualified-handoff.js";
import {processCampaignResearchMessages} from "./campaign-research-handoff.js";
import {processCampaignOutreachPreviews} from "./campaign-outreach-preview.js";
import {processGameOnOutreachPreviews} from "./gameon-outreach-preview.js";
import {isAssuranceSlot,runHourlyOperationalAssurance} from "./operational-assurance.js";
import { getLarkAccessToken } from "../../../functions/lark-access-token.mjs";
import { matchesAcceptedAcquisitionSentMessage } from "./acquisition-sent-evidence.js";
const APP_ID = "cli_aa51193ab178de2b";
const MAIL_API = "https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages";

function safeInfrastructureFailure(error) {
  const message = String(error instanceof Error ? error.message : "").trim().toLowerCase();
  if (/(?:daily\s+read|rows?\s+read|read\s+limit|too many rows|quota.*read|read.*quota)/.test(message)) return "d1_daily_read_limit";
  if (/database is locked|sqlite_busy/.test(message)) return "d1_busy";
  if (/no such table/.test(message)) return "d1_missing_table";
  if (/no such column/.test(message)) return "d1_missing_column";
  if (/^refresh_http_\d{3}(?:_[a-z0-9-]{1,24})?$/.test(message)) return message.slice(0, 48);
  if (/^oauth_[a-z0-9_-]{1,40}$/.test(message)) return message;
  if (/^[a-z0-9]+(?:_[a-z0-9]+){1,8}$/.test(message)) return message.slice(0, 48);
  return "unclassified_infrastructure_error";
}

export function classifyScheduledMailFailure(code) {
  const safeCode = String(code ?? "");
  if (safeCode === "refresh_in_progress" || safeCode === "mail_poll_not_due") return "deferred";
  if (safeCode === "lark_quota_backoff" || safeCode === "mail_99991403") return "blocked";
  if (safeCode === "mailbox_not_connected") return "blocked";
  if (safeCode === "refresh_expired" || safeCode === "reauthorization_required" ||
      safeCode.startsWith("oauth_") || /^refresh_http_\d{3}_20064$/.test(safeCode) ||
      safeCode === "lark_scope_missing" || safeCode === "mail_99991679" ||
      safeCode === "lark_mailbox_profile_http_400_99991679") {
    return "reauthorization_required";
  }
  return "failed";
}

function decode64(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encode64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function encode64url(bytes) {
  return encode64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function cipherKey(secret) {
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`ewm-lark-user-token-v1:${secret}`),
  );
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function decrypt(value, iv, key) {
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode64(iv) },
    key,
    decode64(value),
  );
  return new TextDecoder().decode(clear);
}

async function encrypt(value, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(value),
  );
  return { ciphertext: encode64(new Uint8Array(ciphertext)), iv: encode64(iv) };
}

function unwrapToken(payload) {
  if (!payload || payload.error || (payload.code !== undefined && Number(payload.code) !== 0)) {
    const code = payload?.code ?? payload?.error ?? "unknown";
    throw new Error(`oauth_${String(code).replace(/[^a-z0-9_-]/gi, "_").slice(0, 40)}`);
  }
  return payload.data ?? payload;
}

async function accessToken(env) {
  return getLarkAccessToken(env.DB, env.LARK_APP_SECRET, APP_ID);
}
async function larkJson(response) {
  const payload = await response.json();
  if (!response.ok || payload.code !== 0) {
    throw new Error(`mail_${payload.code ?? response.status}`);
  }
  return payload;
}

function messageTime(message, fallback) {
  if (message.internal_date && /^\d{10,16}$/.test(message.internal_date)) {
    const parsed = new Date(Number(message.internal_date));
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return fallback;
}

function bodyText(message) {
  const value = message.body_plain_text || message.body_preview || "";
  if (!value) return "";
  try {
    const binary = decode64(value);
    return new TextDecoder().decode(binary).slice(0, 20_000);
  } catch {
    return value.slice(0, 20_000);
  }
}

function visibleReplyText(value) {
  const text = String(value ?? "").replace(/\r\n?/g, "\n").slice(0, 20_000);
  const quoteStart = text.search(/^\s*(?:On .{1,240}\bwrote:|[-_]{2,}\s*Original Message\s*[-_]{2,}|From:\s+[^\n]+)$/im);
  const currentReply = quoteStart >= 0 ? text.slice(0, quoteStart) : text;
  return currentReply.split("\n")
    .filter((line) => !/^\s*>/.test(line))
    .join("\n")
    .trim()
    .slice(0, 2_000);
}

export function classifyContactIntent(value) {
  const text = visibleReplyText(value).replace(/\s+/g, " ").trim();
  if (!text) return "none";

  const fullOptOut = /\b(?:stop\s+contacting\s+me|do\s+not\s+contact\s+me|don't\s+contact\s+me|no\s+further\s+contact|leave\s+me\s+alone|remove\s+me\s+from\s+(?:your\s+)?contacts?)\b/i;
  if (fullOptOut.test(text) || /^(?:stop|do not contact me|don't contact me)[.!\s]*$/i.test(text)) {
    return "do_not_contact";
  }

  const marketingOptOut = /\b(?:please\s+unsubscribe(?:\s+me)?|unsubscribe\s+me)\b|\bremove\s+me\s+from\s+(?:your\s+)?(?:mailing\s+list|newsletter|marketing\s+emails?)\b|\bstop\s+sending\s+me\s+(?:the\s+)?(?:marketing|promotional|newsletter)\s+emails?\b/i;
  if (marketingOptOut.test(text) || /^unsubscribe[.!\s]*$/i.test(text)) {
    return "marketing_unsubscribe";
  }
  return "none";
}

export function classifyReplyNextAction(value) {
  const text = visibleReplyText(value).replace(/\s+/g, " ").trim();
  if (!text) return "Review customer reply";
  const contactIntent = classifyContactIntent(text);
  if (contactIntent === "do_not_contact") return "Review customer contact opt-out";
  if (contactIntent === "marketing_unsubscribe") return "Review customer marketing preference";

  if (/\b(?:fire|smoke|burning|burnt smell|electric shock|electrocuted|sparking|sparks|exposed wire|unsafe|dangerous)\b/i.test(text)) {
    return "URGENT: escalate reported safety issue to Class A";
  }
  if (/\b(?:fault|not working|stopped working|broken|damaged|damage|inverter|battery (?:error|fault|problem)|system (?:error|fault|problem|issue)|installation issue|commissioning|warranty|export meter|meter (?:fault|problem)|complaint)\b/i.test(text)) {
    return "Escalate reported installation or warranty issue to Class A";
  }

  if (/\b(?:not now|not ready yet|need(?: some)? (?:more )?time|give me (?:some )?time|contact me (?:again )?later|(?:call|contact) me (?:again )?(?:after|in|on|next|tomorrow|later this week|later this month)\b|follow up (?:after|in|on|next|tomorrow)\b)\b/i.test(text)) {
    return "Review customer requested timing";
  }
  if (/\b(?:please\s+)?(?:call|phone)\s+me\b|\b(?:can|could|would)\s+we\s+(?:talk|speak|chat)\s+by\s+phone\b|\bi(?:'d| would)\s+prefer\s+(?:a\s+)?phone\s+call\b/i.test(text)) {
    return "Review customer phone request";
  }
  if (/\b(?:can|could|would)\s+we\s+(?:book|schedule|arrange)\b|\bplease\s+(?:book|schedule|arrange)\s+(?:a\s+)?(?:call|meeting|appointment)\b|\bi(?:'d| would)\s+like\s+to\s+(?:book|schedule|arrange)\b/i.test(text)) {
    return "Review customer appointment request";
  }
  if (/\b(?:please\s+)?email\s+me\s+instead\b|\bi(?:'d| would)\s+prefer\s+(?:email|phone|a\s+call)\b/i.test(text)) {
    return "Review customer contact preference";
  }
  return "Review customer reply";
}


function melbourneCalendarDate(value) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

function melbourneOffsetMinutes(value) {
  const instant = new Date(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant).map(part => [part.type, part.value]));
  const wallClock = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute), Number(parts.second));
  return (wallClock - instant.getTime()) / 60_000;
}

function melbourneMorningAfter(value, dayCount) {
  const current = melbourneCalendarDate(value);
  const target = new Date(Date.UTC(current.year, current.month - 1, current.day + dayCount));
  const year = target.getUTCFullYear(), month = target.getUTCMonth(), day = target.getUTCDate();
  const localNineAsUtc = Date.UTC(year, month, day, 9, 0, 0);
  const approximate = localNineAsUtc - 11 * 60 * 60_000;
  const offset = melbourneOffsetMinutes(approximate);
  return new Date(localNineAsUtc - offset * 60_000).toISOString();
}


function nextMelbourneMonday(value) {
  const current = melbourneCalendarDate(value);
  const weekday = new Date(Date.UTC(current.year, current.month - 1, current.day)).getUTCDay();
  const daysUntilMonday = weekday === 1 ? 7 : (8 - weekday) % 7;
  return melbourneMorningAfter(value, daysUntilMonday);
}

export function requestedFollowUpAt(value, receivedAt) {
  const text = visibleReplyText(value).replace(/\s+/g, " ").trim();
  if (classifyReplyNextAction(text) !== "Review customer requested timing") return null;
  if (/\btomorrow\b/i.test(text)) return melbourneMorningAfter(receivedAt, 1);
  if (/\bnext week\b/i.test(text)) return nextMelbourneMonday(receivedAt);
  const relative = text.match(/\b(?:in|after)\s+(\d{1,2})\s+(days?|weeks?)\b/i);
  if (!relative) return null;
  const count = Number(relative[1]);
  if (count < 1 || count > 90) return null;
  const days = relative[2].toLowerCase().startsWith("week") ? count * 7 : count;
  return melbourneMorningAfter(receivedAt, days);
}

async function listInboxPage(headers, pageToken = null, folderId = "INBOX") {
  const listUrl = new URL(MAIL_API);
  listUrl.searchParams.set("page_size", "20");
  listUrl.searchParams.set("folder_id", folderId);
  if (pageToken) listUrl.searchParams.set("page_token", pageToken);
  const payload = await larkJson(await fetch(listUrl, { headers }));
  const data = payload.data ?? {};
  const ids = (Array.isArray(data.items) ? data.items : [])
    .map((item) => typeof item === "string" ? item : item?.message_id)
    .filter((id) => typeof id === "string" && id.length > 0)
    .slice(0, 20);
  return {
    ids,
    hasMore: data.has_more === true,
    pageToken: typeof data.page_token === "string" && data.page_token ? data.page_token : null,
  };
}

export async function syncInbox(env) {
  const token = await accessToken(env);
  const headers = { authorization: `Bearer ${token}`, accept: "application/json" };
  const previousSync = await env.DB.prepare("SELECT last_synced_at FROM lark_mail_connection WHERE id=1").first();
  const previousSyncMs = Date.parse(previousSync?.last_synced_at ?? "");
  const firstSyncCutoff = Date.now() - 15 * 60_000;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lark_mail_sync_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    page_token TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  const savedCursor = await env.DB.prepare("SELECT page_token FROM lark_mail_sync_state WHERE id=1").first();
  const firstPage = await listInboxPage(headers);
  const pages = [firstPage];
  let cursor = firstPage.hasMore ? (savedCursor?.page_token || firstPage.pageToken) : null;
  let pagesScanned = 1;
  const seenCursors = new Set();
  let resetExpiredCursor = false;
  while (cursor && pagesScanned < 5 && !seenCursors.has(cursor)) {
    seenCursors.add(cursor);
    let page;
    try {
      page = await listInboxPage(headers, cursor);
    } catch (error) {
      if (!resetExpiredCursor && cursor === savedCursor?.page_token && firstPage.pageToken &&
          firstPage.pageToken !== cursor && error instanceof Error && error.message === "mail_1230001") {
        cursor = firstPage.pageToken;
        resetExpiredCursor = true;
        continue;
      }
      throw error;
    }
    pages.push(page);
    pagesScanned += 1;
    cursor = page.hasMore ? page.pageToken : null;
  }
  const ids = [...new Set(pages.flatMap((page) => page.ids))].slice(0, 100);
  const messages = [];
  for (let offset = 0; offset < ids.length; offset += 20) {
    const messageIds = ids.slice(offset, offset + 20);
    const detailPayload = await larkJson(await fetch(`${MAIL_API}/batch_get`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ format: "plain_text_full", message_ids: messageIds }),
    }));
    messages.push(...(detailPayload.data?.messages ?? []));
  }

  const syncedAt = new Date().toISOString();
  let matchedCount = 0;
  let replyCount = 0;
  let contactOptOutCount = 0;
  let marketingUnsubscribeCount = 0;
  let deliveryBounces = 0;
  let deliveryTemporaries = 0;
  let deliveryReputationHolds = 0;
  let deliveryUnclassified = 0;
  let deliveryBounceNotices = 0;
  let deliveryBouncesUnmatched = 0;
  for (const message of messages) {
    if (!message.message_id || !ids.includes(message.message_id)) continue;
    const email = (message.head_from?.mail_address ?? "").trim().toLowerCase();
    if (!email) continue;

    // Delivery notices come from Lark mailer-daemon, not the prospect.
    // Resolve exact original Sent evidence before suppressing that recipient.
    // Isolate a malformed/failing notice so OTHER campaigns and Inbox replies continue.
    let bounce;
    try {
      bounce = await processAcquisitionBounce(env,message,messageTime(message,syncedAt),bodyText(message));
    } catch (error) {
      console.error("ewm_lark_bounce_intake_deferred",safeInfrastructureFailure(error));
      bounce = {checked:false};
    }
    if (bounce?.checked) {
      deliveryBounceNotices += 1;
      deliveryBounces += Number(bounce.recorded||0);
      deliveryTemporaries += Number(bounce.deferred_recorded||0);
      deliveryReputationHolds += Number(bounce.reputation_recorded||0);
      deliveryUnclassified += Number(bounce.unclassified_recorded||0);
      if (bounce.unmatched) deliveryBouncesUnmatched += 1;
      continue;
    }

    const matching = await env.DB.prepare(`SELECT id, person_id, opportunity_id, email
      FROM enquiries WHERE lower(email)=? ORDER BY created_at DESC LIMIT 2`).bind(email).all();
    // Prospect replies and opt-outs are recorded independently of customer enquiries.
    // This check runs before the enquiry-only filter, so campaign replies are not lost.
    await processAcquisitionInboxMessage(env, message, messageTime(message, syncedAt),
      bodyText(message), classifyContactIntent(bodyText(message)));
    if (matching.results?.length !== 1) continue;
    const enquiry = matching.results[0];
    const person = await env.DB.prepare("SELECT id FROM people WHERE id=? LIMIT 1")
      .bind(enquiry.person_id).first();
    if (!person) continue;

    matchedCount += 1;
    const receivedAt = messageTime(message, syncedAt);
    const receivedAtMs = Date.parse(receivedAt);
    const isNewSincePreviousSync = Number.isFinite(receivedAtMs) && receivedAtMs >
      (Number.isFinite(previousSyncMs) ? previousSyncMs : firstSyncCutoff);
    const content = bodyText(message);
    const contactIntent = classifyContactIntent(content);
    const replyNextAction = classifyReplyNextAction(content);
    const requestedAt = replyNextAction === "Review customer requested timing"
      ? requestedFollowUpAt(content, receivedAt)
      : null;
    const nextActionAt = requestedAt ?? receivedAt;
    const attachments = (message.attachments ?? []).slice(0, 50).map((file) => ({
      id: file.id,
      filename: file.filename,
      attachment_type: file.attachment_type,
      is_inline: file.is_inline,
      cid: file.cid,
    }));

    await env.DB.prepare(`INSERT INTO lark_mail_messages
      (message_id, thread_id, folder_id, subject, from_email, from_name, to_json, received_at,
       body_text, attachments_json, person_id, enquiry_id, synced_at)
      VALUES (?, ?, 'INBOX', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(message_id) DO UPDATE SET thread_id=excluded.thread_id, folder_id='INBOX',
       subject=excluded.subject, from_email=excluded.from_email, from_name=excluded.from_name,
       to_json=excluded.to_json, received_at=excluded.received_at, body_text=excluded.body_text,
       attachments_json=excluded.attachments_json, person_id=excluded.person_id,
       enquiry_id=excluded.enquiry_id, synced_at=excluded.synced_at`)
      .bind(
        message.message_id,
        message.thread_id ?? null,
        (message.subject ?? "").slice(0, 998),
        email,
        (message.head_from?.name ?? "").slice(0, 250),
        JSON.stringify(message.to ?? []),
        receivedAt,
        content,
        JSON.stringify(attachments),
        person.id,
        enquiry.id,
        syncedAt,
      )
      .run();

    const eventId = `lark-inbound:${message.message_id}`;
    const event = await env.DB.prepare("SELECT id FROM activity_events WHERE id=? LIMIT 1")
      .bind(eventId).first();
    if (!event) {
      const statements = [
        env.DB.prepare(`INSERT OR IGNORE INTO activity_events
          (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
          VALUES (?, ?, ?, 'customer_email_received', ?, ?, ?)`)
          .bind(
            eventId,
            enquiry.id,
            enquiry.opportunity_id,
            "Customer email received; review the linked mailbox message",
            JSON.stringify({
              source: "lark_follow_up_worker",
              provider_message_id: message.message_id,
              thread_id: message.thread_id ?? null,
              attachment_count: attachments.filter((file) => !file.is_inline).length,
              reply_next_action: replyNextAction,
            }),
            receivedAt,
          ),
      ];
      if (isNewSincePreviousSync) {
        statements.unshift(env.DB.prepare(`UPDATE opportunities SET next_action=?,
          next_action_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
          .bind(replyNextAction, nextActionAt, enquiry.opportunity_id));
      }
      if (contactIntent === "do_not_contact") {
        statements.push(
          env.DB.prepare("UPDATE people SET do_not_contact=1 WHERE id=?").bind(person.id),
          env.DB.prepare(`UPDATE opportunities SET next_action='Review customer contact opt-out',
            next_action_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
            .bind(receivedAt, enquiry.opportunity_id),
          env.DB.prepare(`INSERT OR IGNORE INTO activity_events
            (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
            VALUES (?, ?, ?, 'customer_contact_opt_out', ?, ?, ?)`)
            .bind(
              `${eventId}:contact-control`,
              enquiry.id,
              enquiry.opportunity_id,
              "Customer requested no further contact; contact suppressed",
              JSON.stringify({ source: "lark_follow_up_worker", provider_message_id: message.message_id }),
              receivedAt,
            ),
        );
        contactOptOutCount += 1;
      } else if (contactIntent === "marketing_unsubscribe") {
        statements.push(
          env.DB.prepare(`UPDATE enquiries SET marketing_consent=0,
            marketing_consent_recorded_at=? WHERE person_id=?`)
            .bind(receivedAt, person.id),
          env.DB.prepare(`INSERT OR IGNORE INTO activity_events
            (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
            VALUES (?, ?, ?, 'customer_marketing_unsubscribe', ?, ?, ?)`)
            .bind(
              `${eventId}:contact-control`,
              enquiry.id,
              enquiry.opportunity_id,
              "Customer unsubscribed from marketing email",
              JSON.stringify({ source: "lark_follow_up_worker", provider_message_id: message.message_id }),
              receivedAt,
            ),
        );
        marketingUnsubscribeCount += 1;
      }
      await env.DB.batch(statements);
      replyCount += 1;
    }
  }

  await env.DB.prepare(`INSERT INTO lark_mail_sync_state (id, page_token, updated_at)
    VALUES (1, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET page_token=excluded.page_token, updated_at=CURRENT_TIMESTAMP`)
    .bind(cursor)
    .run();
  await env.DB.prepare(`UPDATE lark_mail_connection SET last_synced_at=?,
    last_error_code=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=1`).bind(syncedAt).run();
  // Important customer replies and opt-outs are handled FIRST. Private
  // media/research transfer is a separate low-priority intake afterward.
  const internalTransfer=await processInternalTransferMessages(env,messages,token)
    .catch(()=>({status:"internal_transfer_unavailable",matched:0,stored:0,held:0,blocked:0}));
  console.log("ewm_internal_transfer_intake",JSON.stringify(internalTransfer));
  // Process held official-source intelligence after Lark has staged attachments.
  // The daily native manager may have run earlier in this same cron invocation.
  // Existing gated verifier limits each pass to two receipts, checks the actual
  // official source and creates INTERNAL jobs only; failed sources remain held.
  const internalIntelligence=await reconcileHeldIntelligence(env.DB)
    .catch(()=>({status:"intelligence_verification_unavailable",processed:0,inserted:0,assigned:0}));
  console.log("ewm_internal_intelligence_reconciliation",JSON.stringify(internalIntelligence));
  // Restore original Library source CONTENT to private storage only after the
  // source ID and exact file path match the immutable inventory. Create one
  // deduplicated internal research job, never a prospect or email permission.
  const historicalRecovery=await reconcileHeldHistoricalResearch(env)
    .catch(()=>({status:"historical_recovery_unavailable",processed:0,staged:0}));
  console.log("ewm_historical_research_recovery",JSON.stringify(historicalRecovery));
  // ChatGPT completed its external research and wrote final personalised
  // messages upstream. Import only the verified minimum and place them in
  // the existing Lark scheduled sender; never send from an email attachment.
  const qualifiedHandoff=await processChatGptOutreachMessages(env,messages,bodyText)
    .catch(()=>({status:"qualified_handoff_unavailable",ready:0}));
  console.log("ewm_chatgpt_qualified_handoff",JSON.stringify(qualifiedHandoff));
  // Campaign-aware research is a separate R2-only private intake; legacy
  // approved V1 outreach keeps running without modification or rerouting.
  const campaignResearch=await processCampaignResearchMessages(env,messages,bodyText)
    .catch(()=>({status:"campaign_research_intake_unavailable",accepted:0}));
  console.log("ewm_campaign_research_handoff",JSON.stringify(campaignResearch));
  const gameOnPreviews=await processGameOnOutreachPreviews(env,messages,bodyText)
    .catch(()=>({status:"gameon_previews_unavailable",prepared:0}));
  console.log("ewm_gameon_outreach_previews",JSON.stringify(gameOnPreviews));
  const campaignPreviews=await processCampaignOutreachPreviews(env,messages,bodyText)
    .catch(()=>({status:"campaign_previews_unavailable",prepared:0}));
  console.log("ewm_campaign_outreach_previews",JSON.stringify(campaignPreviews));
  return {
    campaign_previews:campaignPreviews,
    gameon_previews:gameOnPreviews,
    campaign_research:campaignResearch,
    qualified_handoff:qualifiedHandoff,
    internal_transfer:internalTransfer,
    internal_intelligence:internalIntelligence,
    historical_recovery:historicalRecovery,
    listed: ids.length,
    pages_scanned: pagesScanned,
    backlog_pending: Boolean(cursor),
    matched: matchedCount,
    new_replies: replyCount,
    contact_opt_outs: contactOptOutCount,
    marketing_unsubscribes: marketingUnsubscribeCount,
    delivery_bounce_notices: deliveryBounceNotices,
    new_delivery_bounces: deliveryBounces,
    new_temporary_delivery_failures: deliveryTemporaries,
    new_reputation_delivery_holds: deliveryReputationHolds,
    new_unclassified_delivery_issues: deliveryUnclassified,
    delivery_bounces_unmatched: deliveryBouncesUnmatched,
    synced_at: syncedAt,
  };
}

// Section 3.14. The mailbox accepting a send does not prove delivery.
// Only the exact provider message from Lark's Sent folder can advance a
// queued assessment to sent_confirmed. Never infer from an email address alone.
export function assessmentSentFolderMatch(candidate, message) {
  if (!candidate || !message) return false;
  if (candidate.queue_status !== "accepted_by_lark" ||
      candidate.receipt_status !== "accepted_by_lark") return false;
  const id = String(message.message_id || "");
  if (!id || candidate.provider_message_id !== id ||
      candidate.receipt_message_id !== id) return false;
  const recipients = Array.isArray(message.recipients) ? message.recipients : [];
  if (recipients.length !== 1 ||
      recipients[0] !== String(candidate.recipient_email || "").trim().toLowerCase())
    return false;
  if (String(message.from_email || "").trim().toLowerCase() !== "mark@energywithmark.com.au")
    return false;
  if (typeof message.subject !== "string" || message.subject.trim() !==
      String(candidate.subject || "").trim()) return false;
  const approved = Date.parse(candidate.approved_at || "");
  const sent = Date.parse(message.sent_at || "");
  // A few minutes' tolerance allows for provider clock skew, not old messages.
  if (!Number.isFinite(approved) || !Number.isFinite(sent) ||
      sent < approved - 5 * 60000) return false;
  return true;
}

export async function confirmAssessmentSentMessage(env, message) {
  const id = String(message?.message_id || "");
  if (!id || !env?.DB) return false;
  const matches = await env.DB.prepare(
    "SELECT q.request_id,q.enquiry_id,q.opportunity_id,q.recipient_email,q.subject,"+
    "q.report_sha256,q.approved_at,q.status AS queue_status,q.provider_message_id,"+
    "r.status AS receipt_status,r.provider_message_id AS receipt_message_id "+
    "FROM assessment_delivery_queue q JOIN assessment_delivery_receipts r ON r.request_id=q.request_id "+
    "WHERE q.provider_message_id=? AND r.provider_message_id=? "+
    "AND q.status='accepted_by_lark' AND r.status='accepted_by_lark' LIMIT 2"
  ).bind(id,id).all();
  if ((matches.results || []).length !== 1) return false;
  const row=matches.results[0];
  if (!assessmentSentFolderMatch(row,message)) return false;
  const now = new Date().toISOString();
  const approvedEventId="assessment-delivery-approved:"+row.request_id;
  const proofEventId="assessment-delivery-sent-confirmed:"+row.request_id;
  const sentEventId="assessment-sent:"+row.request_id;
  const planningEventId="assessment-follow-up-planning:"+row.request_id;
  const planningDue=nextAssessmentOwnerReviewAt(now);
  const details=JSON.stringify({
    source:"lark_sent_folder_sync",request_id:row.request_id,
    provider_message_id:id,report_sha256:row.report_sha256,
    recipient_verified:true,subject_verified:true,customer_contacted:true
  });
  // D1 batch is atomic: status, audit, CRM progress and customer follow-up
  // are all tied to the same immutable approved request.
  await env.DB.batch([
    env.DB.prepare("UPDATE assessment_delivery_queue SET status='sent_confirmed',"+
      "updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND provider_message_id=? "+
      "AND report_sha256=? AND status='accepted_by_lark'")
      .bind(row.request_id,id,row.report_sha256),
    env.DB.prepare("UPDATE assessment_delivery_receipts SET status='sent_confirmed',"+
      "confirmed_at=? WHERE request_id=? AND provider_message_id=? "+
      "AND report_sha256=? AND status='accepted_by_lark'")
      .bind(now,row.request_id,id,row.report_sha256),
    env.DB.prepare("UPDATE assessment_reports SET status='sent',updated_at=? "+
      "WHERE id=(SELECT json_extract(details_json,'$.report_id') FROM activity_events "+
      "WHERE id=? AND event_type='assessment_delivery_approved' LIMIT 1) "+
      "AND enquiry_id=? AND sha256=? AND status='approved' AND EXISTS("+
      "SELECT 1 FROM assessment_delivery_queue "+
      "WHERE request_id=? AND provider_message_id=? AND status='sent_confirmed')")
      .bind(now,approvedEventId,row.enquiry_id,row.report_sha256,row.request_id,id),
    env.DB.prepare("INSERT OR IGNORE INTO activity_events "+
      "(id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) "+
      "SELECT ?,q.enquiry_id,q.opportunity_id,'assessment_delivery_sent_confirmed',"+
      "'Lark Sent-folder sync confirmed the exact approved assessment email',?,? "+
      "FROM assessment_delivery_queue q "+
      "JOIN assessment_delivery_receipts r ON r.request_id=q.request_id "+
      "WHERE q.request_id=? AND q.provider_message_id=? "+
      "AND q.status='sent_confirmed' AND r.status='sent_confirmed' AND "+
      "EXISTS(SELECT 1 FROM assessment_reports ar WHERE ar.enquiry_id=q.enquiry_id "+
      "AND ar.sha256=q.report_sha256 AND ar.status='sent')")
      .bind(proofEventId,details,now,row.request_id,id),
    env.DB.prepare("INSERT OR IGNORE INTO activity_events "+
      "(id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) "+
      "SELECT ?,q.enquiry_id,q.opportunity_id,'assessment_sent',"+
      "'Customer assessment confirmed in Lark Sent; eligible for owner-scheduled follow-up',?,? "+
      "FROM assessment_delivery_queue q JOIN assessment_delivery_receipts r "+
      "ON r.request_id=q.request_id WHERE q.request_id=? AND q.provider_message_id=? "+
      "AND q.status='sent_confirmed' AND r.status='sent_confirmed' "+
      "AND EXISTS(SELECT 1 FROM activity_events a WHERE a.id=? "+
      "AND a.event_type='assessment_delivery_sent_confirmed')")
      .bind(sentEventId,details,message.sent_at,row.request_id,id,proofEventId),
    env.DB.prepare("INSERT OR IGNORE INTO activity_events "+
      "(id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) "+
      "SELECT ?,q.enquiry_id,q.opportunity_id,'assessment_follow_up_planning_required',"+
      "'Assessment confirmed in Lark Sent: review response and plan customer follow-up',?,? "+
      "FROM assessment_delivery_queue q "+
      "WHERE q.request_id=? AND q.provider_message_id=? AND q.status='sent_confirmed' "+
      "AND EXISTS(SELECT 1 FROM activity_events a WHERE a.id=? "+
      "AND a.event_type='assessment_delivery_sent_confirmed')")
      .bind(planningEventId,JSON.stringify({
        source:"verified_assessment_sent",request_id:row.request_id,
        due_at:planningDue,requires_owner_review:true,
        automatic_customer_message:false
      }),now,row.request_id,id,proofEventId),
    // Respect an owner's existing plan. Only replace an overdue generic task.
    env.DB.prepare("UPDATE opportunities SET "+
      "next_action='Review sent assessment and arrange customer follow-up',"+
      "next_action_at=?,updated_at=CURRENT_TIMESTAMP "+
      "WHERE id=? AND stage NOT IN ('closed','closed_not_proceeding','declined','complete','won','accepted') "+
      "AND next_action IN ('Review enquiry','Review assessment','Prepare customer assessment',"+
      "'Review assessment for owner approval','Send assessment') "+
      "AND julianday(next_action_at)<=julianday(?) "+
      "AND NOT EXISTS(SELECT 1 FROM people p WHERE p.id=opportunities.person_id "+
      "AND p.do_not_contact=1) "+
      "AND NOT EXISTS(SELECT 1 FROM activity_events a WHERE a.opportunity_id=? "+
      "AND a.event_type IN ('owner_follow_up_updated','owner_task_completed',"+
      "'owner_customer_progress_updated','owner_contact_preference_updated') "+
      "AND julianday(a.occurred_at)>julianday(?)) "+
      "AND EXISTS(SELECT 1 FROM activity_events a WHERE a.id=? "+
      "AND a.event_type='assessment_follow_up_planning_required')")
      .bind(planningDue,row.opportunity_id,now,row.opportunity_id,row.approved_at,planningEventId)
  ]);
  const verified = await env.DB.prepare(
    "SELECT q.status AS queue_status,r.status AS receipt_status,ar.status AS report_status,"+
    "a.id AS confirmation_id "+
    "FROM assessment_delivery_queue q JOIN assessment_delivery_receipts r ON r.request_id=q.request_id "+
    "JOIN activity_events approval ON approval.id=? "+
    "JOIN assessment_reports ar ON ar.id=json_extract(approval.details_json,'$.report_id') "+
    "LEFT JOIN activity_events a ON a.id=? "+
    "WHERE q.request_id=? AND q.provider_message_id=? "+
    "AND ar.enquiry_id=q.enquiry_id AND ar.sha256=q.report_sha256 LIMIT 1"
  ).bind(approvedEventId,proofEventId,row.request_id,id).first();
  return verified?.queue_status==="sent_confirmed" &&
    verified?.receipt_status==="sent_confirmed" &&
    verified?.report_status==="sent" && verified?.confirmation_id===proofEventId;
}

export async function syncSentMessages(env) {
  const token = await accessToken(env);
  const headers = { authorization: `Bearer ${token}`, accept: "application/json" };
  // Schema is installed separately by migration 0014_lark_mail_folder_sync_state.sql.
  const saved = await env.DB.prepare("SELECT page_token, backfill_complete FROM lark_mail_folder_sync_state WHERE folder_id='SENT'").first();
  const firstPage = await listInboxPage(headers, null, "SENT");
  const pages = [firstPage];
  const backfillWasComplete = Number(saved?.backfill_complete) === 1;
  let cursor = backfillWasComplete
    ? null
    : (saved?.page_token || (firstPage.hasMore ? firstPage.pageToken : null));
  let pagingIncomplete = !backfillWasComplete && firstPage.hasMore && !firstPage.pageToken;
  let pagesScanned = 1;
  const seenCursors = new Set();
  let resetExpiredCursor = false;
  while (cursor && pagesScanned < 5 && !seenCursors.has(cursor)) {
    seenCursors.add(cursor);
    let page;
    try {
      page = await listInboxPage(headers, cursor, "SENT");
    } catch (error) {
      if (!resetExpiredCursor && cursor === saved?.page_token && firstPage.pageToken &&
          firstPage.pageToken !== cursor && error instanceof Error && error.message === "mail_1230001") {
        cursor = firstPage.pageToken;
        resetExpiredCursor = true;
        continue;
      }
      throw error;
    }
    pages.push(page);
    pagesScanned += 1;
    if (page.hasMore && !page.pageToken) {
      pagingIncomplete = true;
      cursor = null;
    } else {
      cursor = page.hasMore ? page.pageToken : null;
    }
  }
  const ids = [...new Set(pages.flatMap(page => page.ids))].slice(0, 100);
  const messages = [];
  for (let offset = 0; offset < ids.length; offset += 20) {
    const messageIds = ids.slice(offset, offset + 20);
    const payload = await larkJson(await fetch(`${MAIL_API}/batch_get`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ format: "metadata", message_ids: messageIds }),
    }));
    messages.push(...(payload.data?.messages ?? []));
  }

  // Index metadata only for exact provider-accepted acquisition sends when the
  // recipient is not already a CRM person or enquiry. Unrelated mailbox Sent
  // traffic remains outside the CRM sync boundary.
  const indexedMessageIds = [...new Set(messages.map(message => message?.message_id)
    .filter(id => typeof id === "string" && ids.includes(id)))];
  const acquisitionDeliveries = new Map();
  if (indexedMessageIds.length) {
    const placeholders = indexedMessageIds.map(() => "?").join(",");
    const accepted = await env.DB.prepare(`SELECT d.provider_message_id,
      draft.subject AS expected_subject, prospect.contact_email
      FROM acquisition_outreach_deliveries d
      JOIN acquisition_outreach_drafts draft ON draft.id=d.draft_id
      JOIN acquisition_prospects prospect ON prospect.id=d.prospect_id
      WHERE d.provider='lark_mail' AND d.status='sent'
        AND d.provider_message_id IN (${placeholders})
      LIMIT 100`).bind(...indexedMessageIds).all();
    for (const row of accepted.results ?? []) {
      if (row?.provider_message_id) acquisitionDeliveries.set(row.provider_message_id, row);
    }
  }

  const syncedAt = new Date().toISOString();
  let indexed = 0;
  let guarded = 0;
  let assessmentConfirmed = 0;
  for (const message of messages) {
    if (!message.message_id || !ids.includes(message.message_id)) continue;
    const rawRecipients = [message.to, message.cc, message.bcc]
      .filter(Array.isArray).flat()
      .map(entry => (entry?.mail_address ?? "").trim().toLowerCase())
      .filter(Boolean);
    const recipients = [...new Set(rawRecipients)];
    if (!recipients.length) continue;
    const sentAt = messageTime(message, syncedAt);
    // Exact receipt matching is independent of potentially ambiguous CRM email ownership.
    // A single provider message ID, sender, recipient and subject must all agree.
    try {
      if (await confirmAssessmentSentMessage(env,{
        message_id:message.message_id,
        from_email:message.head_from?.mail_address,
        subject:message.subject,
        recipients,
        sent_at:sentAt
      })) assessmentConfirmed += 1;
    } catch {
      // Keep the provider-accepted state and retry on the next Sent sync;
      // a single failed assessment receipt must not stop all mailbox sync.
      console.error("assessment_sent_confirmation_deferred");
    }
    const recipientParams = recipients.map(() => "?").join(",");
    const [people, enquiries] = await Promise.all([
      env.DB.prepare(`SELECT id, email FROM people WHERE lower(email) IN (${recipientParams}) LIMIT 50`).bind(...recipients).all(),
      env.DB.prepare(`SELECT id, email, opportunity_id FROM enquiries WHERE lower(email) IN (${recipientParams}) ORDER BY created_at DESC LIMIT 50`).bind(...recipients).all(),
    ]);
    const exactAcquisitionSend = matchesAcceptedAcquisitionSentMessage(
      message, acquisitionDeliveries.get(message.message_id), recipients);
    if (!(people.results?.length) && !(enquiries.results?.length) && !exactAcquisitionSend) continue;
    if (recipients.length > 1) {
      for (const enquiry of enquiries.results ?? []) {
        await env.DB.prepare(`INSERT OR IGNORE INTO activity_events
          (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
          VALUES (?, ?, ?, 'customer_contacted_multi_recipient',
            'Sent email had multiple recipients; automated assessment follow-up held for owner review', '{}', ?)`)
          .bind(`lark-multi-recipient:${message.message_id}:${enquiry.id}`, enquiry.id,
            enquiry.opportunity_id, sentAt).run();
        guarded += 1;
      }
      continue;
    }
    const personId = people.results?.length === 1 ? people.results[0].id : null;
    const enquiryId = enquiries.results?.length === 1 ? enquiries.results[0].id : null;
    await env.DB.prepare(`INSERT INTO lark_mail_messages
      (message_id, thread_id, folder_id, subject, from_email, from_name, to_json, received_at,
       body_text, attachments_json, person_id, enquiry_id, synced_at)
      VALUES (?, ?, 'SENT', ?, ?, ?, ?, ?, '', '[]', ?, ?, ?)
      ON CONFLICT(message_id) DO UPDATE SET thread_id=excluded.thread_id, folder_id='SENT',
       subject=excluded.subject, from_email=excluded.from_email, from_name=excluded.from_name,
       to_json=excluded.to_json, received_at=excluded.received_at,
       person_id=excluded.person_id, enquiry_id=excluded.enquiry_id, synced_at=excluded.synced_at`)
      .bind(message.message_id, message.thread_id ?? null, (message.subject ?? "").slice(0, 998),
        (message.head_from?.mail_address ?? "").trim().toLowerCase(),
        (message.head_from?.name ?? "").slice(0, 250), JSON.stringify([...new Map(
          [message.to, message.cc, message.bcc].filter(Array.isArray).flat()
            .map(entry => [(entry?.mail_address ?? "").trim().toLowerCase(), entry])
            .filter(([email]) => email).map(([email, entry]) => [email, { ...entry, mail_address: email }]),
        ).values()]), sentAt, personId, enquiryId, syncedAt).run();
    indexed += 1;
    if (enquiryId) {
      const sendAttempts = await env.DB.prepare("SELECT request_id FROM lark_mail_send_attempts WHERE enquiry_id=? AND provider_message_id=? AND purpose='service_response' LIMIT 10")
        .bind(enquiryId, message.message_id).all();
      const linkedEnquiry = (enquiries.results ?? []).find(item => item.id === enquiryId);
      for (const attempt of sendAttempts.results ?? []) {
        if (!String(attempt.request_id || "").startsWith("aftercare:") || !linkedEnquiry) continue;
        await env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'installation_aftercare_sent_confirmed','Lark Sent-folder sync confirmed the installation aftercare email',?,?)")
          .bind("aftercare-sent-confirmed:" + attempt.request_id, enquiryId, linkedEnquiry.opportunity_id,
            JSON.stringify({ request_id: attempt.request_id, provider_message_id: message.message_id, source: "lark_sent_folder_sync" }),
            new Date(sentAt).toISOString()).run();
      }
    }
  }
  const backfillComplete = !pagingIncomplete && (backfillWasComplete || !cursor);
  await env.DB.prepare(`INSERT INTO lark_mail_folder_sync_state (folder_id, page_token, backfill_complete, updated_at)
    VALUES ('SENT', ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(folder_id) DO UPDATE SET page_token=excluded.page_token,
      backfill_complete=excluded.backfill_complete, updated_at=CURRENT_TIMESTAMP`)
    .bind(backfillComplete ? null : cursor, backfillComplete ? 1 : 0).run();
  return { listed: ids.length, pages_scanned: pagesScanned, indexed, ambiguous_contacts_guarded: guarded, assessment_sent_confirmed: assessmentConfirmed, backfill_complete: backfillComplete, synced_at: syncedAt };
}


function melbourneParts(value) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).map(part => [part.type, part.value]));
  return { weekday: parts.weekday, hour: Number(parts.hour), minute: Number(parts.minute) };
}

function inAssessmentSendWindow(value) {
  const { weekday, hour, minute } = melbourneParts(value);
  return ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday) &&
    (hour > 9 || (hour === 9 && minute >= 15)) &&
    (hour < 17 || (hour === 17 && minute === 0));
}

export function nextAssessmentDeliveryAt(approvedAt) {
  const start = new Date(new Date(approvedAt).getTime() + 20 * 60_000);
  start.setSeconds(0, 0);
  for (let offset = 0; offset <= 8 * 24 * 60; offset += 1) {
    const candidate = new Date(start.getTime() + offset * 60_000);
    const { minute } = melbourneParts(candidate);
    if (minute % 15 === 0 && inAssessmentSendWindow(candidate)) return candidate.toISOString();
  }
  throw new Error("assessment_delivery_window_unavailable");
}


export function assessmentFollowUpHoldCode(row, { hasReply = false, hasBooking = false, hasPriorOutbound = false, now = new Date() } = {}) {
  if (!row || Number(row.do_not_contact) === 1) return "contact_suppressed";
  if (Number(row.contact_consent) !== 1 || row.contact_preference !== "email") return "email_permission_changed";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(row.email ?? ""))) return "invalid_email";
  if (!row.assessment_sent_at || !Number.isFinite(Date.parse(row.assessment_sent_at))) return "assessment_not_confirmed_sent";
  if (!row.owner_follow_up_updated_at || Date.parse(row.owner_follow_up_updated_at) <= Date.parse(row.assessment_sent_at)) return "owner_promised_date_missing";
  if (!row.next_action_at || !Number.isFinite(Date.parse(row.next_action_at)) || Date.parse(row.next_action_at) > new Date(now).getTime()) return "follow_up_not_due";
  if (!row.promised_at || Date.parse(row.promised_at) !== Date.parse(row.next_action_at)) return "promised_date_changed";
  const ownerAction = String(row.owner_follow_up_action ?? "");
  if (!/\b(follow[ -]?up|contact|call|email|reconnect)\b/i.test(ownerAction) ||
      !/\b(assessment|report|results)\b/i.test(ownerAction)) return "no_genuine_assessment_reason";
  // The scheduled automation sends email only. An owner-set phone or call action
  // must stay in the CRM for owner review instead of being converted into email.
  if (/\b(?:call|phone|ring)\b/i.test(ownerAction)) return "follow_up_channel_not_email";
  if (["closed", "closed_not_proceeding", "declined", "complete"].includes(String(row.enquiry_status ?? "").toLowerCase()) ||
      ["closed", "closed_not_proceeding", "declined", "complete"].includes(String(row.opportunity_stage ?? "").toLowerCase())) return "enquiry_closed";
  if (hasReply) return "customer_replied";
  if (hasBooking) return "booking_recorded";
  if (hasPriorOutbound) return "customer_contacted_since_assessment";
  return null;
}

export function assessmentFollowUpDraft(row) {
  const firstName = String(row.customer_name ?? "").trim().split(/\s+/)[0] || "there";
  const sentDate = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", day: "numeric", month: "long", year: "numeric",
  }).format(new Date(row.assessment_sent_at));
  const subject = "Checking in on your Energy With Mark assessment";
  const body = [
    "Hi " + firstName + ",",
    "",
    "I’m following up on the energy assessment we sent on " + sentDate + ".",
    "",
    "If it would be useful, I’m happy to answer questions or talk through the options at a time that suits you. There’s no pressure to proceed. If your plans have changed or you would prefer no further contact, just let me know.",
    "",
    "Kind regards,",
    "Mark",
  ].join("\n");
  return { subject, body };
}

export function assessmentDeliveryHoldCode(row, hasReplyAfterApproval) {
  if (!row || Number(row.do_not_contact) === 1) return "contact_suppressed";
  if (Number(row.contact_consent) !== 1 || row.contact_preference !== "email") return "email_permission_changed";
  if (!row.email || row.email.trim().toLowerCase() !== String(row.recipient_email || "").trim().toLowerCase()) return "recipient_changed";
  const stopped = new Set(["closed", "closed_not_proceeding", "declined", "complete"]);
  const enquiryState = String(row.enquiry_status || "").trim().toLowerCase();
  const opportunityState = String(row.opportunity_stage || "").trim().toLowerCase();
  if (!enquiryState || !opportunityState || stopped.has(enquiryState) || stopped.has(opportunityState)) return "enquiry_closed";
  if (hasReplyAfterApproval) return "customer_replied_after_approval";
  if (!/^[0-9a-f]{64}$/i.test(String(row.report_sha256 || ""))) return "report_hash_invalid";
  return null;
}

async function ensureAssessmentDeliveryTables(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS assessment_delivery_queue (
    request_id TEXT PRIMARY KEY,
    enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
    opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
    recipient_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    report_filename TEXT NOT NULL,
    report_sha256 TEXT NOT NULL,
    approval_sha256 TEXT NOT NULL,
    eml_sha256 TEXT NOT NULL,
    eml_ciphertext TEXT,
    eml_iv TEXT,
    status TEXT NOT NULL CHECK (status IN ('queued','sending','accepted_by_lark','sent_confirmed','uncertain','held','cancelled')),
    approved_at TEXT NOT NULL,
    not_before TEXT NOT NULL,
    provider_draft_id TEXT,
    provider_message_id TEXT,
    error_code TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS assessment_delivery_receipts (
    request_id TEXT PRIMARY KEY,
    provider_message_id TEXT UNIQUE,
    enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
    opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
    recipient_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    report_filename TEXT NOT NULL,
    report_sha256 TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('accepted_by_lark','sent_confirmed')),
    sent_at TEXT NOT NULL,
    confirmed_at TEXT
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lark_mail_send_attempts (
    request_id TEXT PRIMARY KEY,
    enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
    recipient_email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('service_response','marketing')),
    subject TEXT NOT NULL,
    body_sha256 TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('sending','sent','uncertain')),
    provider_draft_id TEXT,
    provider_message_id TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
}

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), value => value.toString(16).padStart(2, "0")).join("");
}

async function holdAssessmentDelivery(env, row, code) {
  await env.DB.prepare(`UPDATE assessment_delivery_queue SET status='held', error_code=?,
    eml_ciphertext=NULL, eml_iv=NULL, updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status IN ('queued','sending')`)
    .bind(code, row.request_id).run();
  return "held";
}

export async function processAssessmentDeliveryQueue(env, now = new Date()) {
  await ensureAssessmentDeliveryTables(env);
  const due = await env.DB.prepare(`SELECT request_id FROM assessment_delivery_queue
    WHERE status='queued' AND not_before<=? ORDER BY not_before ASC LIMIT 5`)
    .bind(now.toISOString()).all();
  let accepted = 0, held = 0, deferred = 0, uncertain = 0;
  for (const item of due.results ?? []) {
    const row = await env.DB.prepare(`SELECT q.request_id, q.enquiry_id, q.opportunity_id, q.recipient_email,
      q.subject, q.report_filename, q.report_sha256, q.approval_sha256, q.eml_sha256, q.eml_ciphertext,
      q.eml_iv, q.approved_at, q.status, e.email, e.contact_consent, e.contact_preference, e.status AS enquiry_status,
      p.do_not_contact, o.stage AS opportunity_stage
      FROM assessment_delivery_queue q
      JOIN enquiries e ON e.id=q.enquiry_id
      JOIN opportunities o ON o.id=q.opportunity_id
      JOIN people p ON p.id=e.person_id
      WHERE q.request_id=? LIMIT 1`).bind(item.request_id).first();
    if (!row || row.status !== "queued") continue;
    if (!inAssessmentSendWindow(now)) {
      const nextWindow = nextAssessmentDeliveryAt(now);
      await env.DB.prepare(`UPDATE assessment_delivery_queue SET not_before=?, updated_at=CURRENT_TIMESTAMP
        WHERE request_id=? AND status='queued'`).bind(nextWindow, row.request_id).run();
      deferred += 1;
      continue;
    }
    let replied = false;
    const inbound = await env.DB.prepare(`SELECT 1 AS found FROM lark_mail_messages
      WHERE enquiry_id=? AND folder_id='INBOX' AND received_at>? LIMIT 1`)
      .bind(row.enquiry_id, row.approved_at).first();
    replied = Boolean(inbound?.found);
    let holdCode = assessmentDeliveryHoldCode(row, replied);
    // Approved customer files and factual inputs are immutable as a delivery decision:
    // if their evidence changes after approval, the existing PDF must be re-reviewed.
    // This read occurs before Lark drafts or messages are created.
    if (!holdCode) {
      const changedEvidence = await env.DB.prepare(`SELECT 1 AS changed_evidence
        WHERE EXISTS (
          SELECT 1 FROM bill_documents
          WHERE enquiry_id=? AND julianday(created_at)>julianday(?)
        ) OR EXISTS (
          SELECT 1 FROM activity_events
          WHERE enquiry_id=? AND event_type IN (
            'customer_bill_documents_received',
            'owner_bill_document_removed',
            'owner_bill_source_facts_reviewed',
            'customer_assessment_chatgpt_handoff_permission'
          ) AND julianday(occurred_at)>julianday(?)
        ) LIMIT 1`)
        .bind(row.enquiry_id, row.approved_at, row.enquiry_id, row.approved_at).first();
      if (changedEvidence?.changed_evidence) holdCode = "assessment_evidence_changed_after_approval";
    }
    if (holdCode) {
      await holdAssessmentDelivery(env, row, holdCode);
      held += 1;
      continue;
    }
    if (!env.LARK_APP_SECRET || !row.eml_ciphertext || !row.eml_iv) {
      await holdAssessmentDelivery(env, row, "mailbox_or_payload_unavailable");
      held += 1;
      continue;
    }

    const claim = await env.DB.prepare(`UPDATE assessment_delivery_queue SET status='sending',
      updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='queued'`).bind(row.request_id).run();
    if (Number(claim.meta?.changes ?? 0) !== 1) continue;

    let providerSendStarted = false;
    try {
      const key = await cipherKey(env.LARK_APP_SECRET);
      const eml = await decrypt(row.eml_ciphertext, row.eml_iv, key);
      const emlHash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(eml)));
      if (emlHash !== row.eml_sha256) {
        await holdAssessmentDelivery(env, row, "approval_payload_integrity_failed");
        held += 1;
        continue;
      }
      const token = await accessToken(env);
      const granted = await env.DB.prepare("SELECT granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1").first();
      if (!String(granted?.granted_scopes ?? "").split(/\s+/).includes("mail:user_mailbox.message:send")) {
        await holdAssessmentDelivery(env, row, "send_scope_missing");
        held += 1;
        continue;
      }
      const draftResponse = await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8", accept: "application/json" },
        body: JSON.stringify({ raw: encode64url(new TextEncoder().encode(eml)) }),
      });
      const draftPayload = await larkJson(draftResponse);
      const draftId = draftPayload.data?.draft?.id ?? draftPayload.data?.draft?.draft_id ?? draftPayload.data?.draft_id;
      if (!draftId) {
        await holdAssessmentDelivery(env, row, "draft_not_confirmed");
        held += 1;
        continue;
      }
      await env.DB.prepare(`UPDATE assessment_delivery_queue SET provider_draft_id=?, updated_at=CURRENT_TIMESTAMP
        WHERE request_id=? AND status='sending'`).bind(draftId, row.request_id).run();
      const attempt = await env.DB.prepare(`INSERT OR IGNORE INTO lark_mail_send_attempts
        (request_id, enquiry_id, recipient_email, purpose, subject, body_sha256, status, provider_draft_id)
        VALUES (?, ?, ?, 'service_response', ?, ?, 'sending', ?)`)
        .bind(row.request_id, row.enquiry_id, row.recipient_email, row.subject, row.approval_sha256, draftId).run();
      if (Number(attempt.meta?.changes ?? 0) !== 1) {
        await holdAssessmentDelivery(env, row, "send_attempt_already_recorded");
        held += 1;
        continue;
      }
      providerSendStarted = true;
      const sentResponse = await fetch(`https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts/${encodeURIComponent(draftId)}/send`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8", accept: "application/json" },
      });
      const sentPayload = await larkJson(sentResponse);
      const messageId = sentPayload.data?.message_id;
      if (!messageId) throw new Error("send_response_missing_message_id");
      const sentAt = new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare(`UPDATE assessment_delivery_queue SET status='accepted_by_lark', provider_message_id=?,
          eml_ciphertext=NULL, eml_iv=NULL, error_code=NULL, updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'`)
          .bind(messageId, row.request_id),
        env.DB.prepare(`UPDATE lark_mail_send_attempts SET status='sent', provider_message_id=?,
          updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'`).bind(messageId, row.request_id),
        env.DB.prepare(`INSERT OR IGNORE INTO assessment_delivery_receipts
          (request_id, provider_message_id, enquiry_id, opportunity_id, recipient_email, subject,
           report_filename, report_sha256, status, sent_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'accepted_by_lark', ?)`)
          .bind(row.request_id, messageId, row.enquiry_id, row.opportunity_id, row.recipient_email,
            row.subject, row.report_filename, row.report_sha256, sentAt),
        env.DB.prepare(`INSERT OR IGNORE INTO activity_events
          (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
          VALUES (?, ?, ?, 'assessment_delivery_accepted', 'Lark accepted the approved assessment email; Sent-folder confirmation is pending', ?, ?)`)
          .bind(`assessment-accepted:${row.request_id}`, row.enquiry_id, row.opportunity_id,
            JSON.stringify({ source: "scheduled_assessment_delivery", request_id: row.request_id, provider_message_id: messageId, report_sha256: row.report_sha256 }), sentAt),
      ]);
      accepted += 1;
    } catch (error) {
      const code = error instanceof Error ? error.message : "delivery_failed";
      const safeCode = /^[a-z_]+_[a-z0-9_-]+$/i.test(code) ? code.slice(0, 48) : "delivery_failed";
      if (providerSendStarted) {
        await env.DB.batch([
          env.DB.prepare(`UPDATE assessment_delivery_queue SET status='uncertain', error_code='send_uncertain',
            eml_ciphertext=NULL, eml_iv=NULL, updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'`).bind(row.request_id),
          env.DB.prepare(`UPDATE lark_mail_send_attempts SET status='uncertain',
            updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'`).bind(row.request_id),
        ]);
        console.error("assessment_delivery_uncertain", row.request_id);
        uncertain += 1;
      } else {
        await holdAssessmentDelivery(env, row, safeCode);
        console.error("assessment_delivery_held", safeCode);
        held += 1;
      }
    }
  }
  return { due: due.results?.length ?? 0, accepted_by_lark: accepted, held, deferred, uncertain };
}


export async function processAssessmentFollowUps(env, now = new Date(), { sentHistoryReady = true } = {}) {
  await ensureAssessmentDeliveryTables(env);
  const candidates = await env.DB.prepare(`SELECT a.id AS assessment_event_id, a.enquiry_id, a.opportunity_id,
      a.occurred_at AS assessment_sent_at, e.name AS customer_name, e.email, e.contact_consent,
      e.contact_preference, e.status AS enquiry_status, o.stage AS opportunity_stage, p.do_not_contact, o.next_action_at,
      json_extract(owner.details_json, '$.next_action') AS owner_follow_up_action,
      json_extract(owner.details_json, '$.next_action_at') AS promised_at,
      owner.occurred_at AS owner_follow_up_updated_at
    FROM activity_events a
    JOIN enquiries e ON e.id=a.enquiry_id
    JOIN people p ON p.id=e.person_id
    JOIN opportunities o ON o.id=a.opportunity_id
    JOIN activity_events owner ON owner.id=(
      SELECT x.id FROM activity_events x
      WHERE x.enquiry_id=a.enquiry_id AND x.opportunity_id=a.opportunity_id
        AND x.event_type='owner_follow_up_updated' AND x.occurred_at>a.occurred_at
      ORDER BY x.occurred_at DESC LIMIT 1
    )
    WHERE a.event_type='assessment_sent' AND o.next_action_at<=?
      AND NOT EXISTS (SELECT 1 FROM activity_events newer
        WHERE newer.enquiry_id=a.enquiry_id AND newer.opportunity_id=a.opportunity_id
          AND newer.event_type='assessment_sent'
          AND (newer.occurred_at>a.occurred_at OR
            (newer.occurred_at=a.occurred_at AND newer.id>a.id)))
      AND json_valid(owner.details_json)
      AND NOT EXISTS (SELECT 1 FROM lark_mail_send_attempts sent
        WHERE sent.request_id='assessment-follow-up:'||a.id)
    ORDER BY o.next_action_at ASC LIMIT 10`).bind(new Date(now).toISOString()).all();

  let sent = 0;
  let held = 0;
  let deferred = 0;
  let uncertain = 0;
  if (!sentHistoryReady) {
    deferred = candidates.results?.length ?? 0;
    return { eligible: candidates.results?.length ?? 0, accepted_by_lark: 0, held, deferred, uncertain, sent_history_backfill_pending: true };
  }
  for (const row of candidates.results ?? []) {
    const inbound = await env.DB.prepare(`SELECT 1 AS found FROM lark_mail_messages
      WHERE enquiry_id=? AND folder_id='INBOX' AND received_at>=? LIMIT 1`)
      .bind(row.enquiry_id, row.assessment_sent_at).first();
    const booking = await env.DB.prepare(`SELECT 1 AS found FROM activity_events
      WHERE enquiry_id=? AND occurred_at>=?
        AND (lower(event_type) LIKE '%book%' OR lower(event_type) LIKE '%appointment%')
      LIMIT 1`).bind(row.enquiry_id, row.assessment_sent_at).first();
    const priorOutbound = await env.DB.prepare(`SELECT 1 AS found FROM lark_mail_messages m,
      json_each(CASE WHEN json_valid(m.to_json) THEN m.to_json ELSE '[]' END) recipient
      WHERE m.folder_id='SENT' AND lower(json_extract(recipient.value, '$.mail_address'))=?
        AND m.received_at>? LIMIT 1`).bind(String(row.email ?? "").trim().toLowerCase(), row.assessment_sent_at).first();
    const ambiguousOutbound = await env.DB.prepare(`SELECT 1 AS found FROM activity_events
      WHERE enquiry_id=? AND event_type='customer_contacted_multi_recipient' AND occurred_at>?
      LIMIT 1`).bind(row.enquiry_id, row.assessment_sent_at).first();
    const holdCode = assessmentFollowUpHoldCode(row, {
      hasReply: Boolean(inbound?.found),
      hasBooking: Boolean(booking?.found),
      hasPriorOutbound: Boolean(priorOutbound?.found || ambiguousOutbound?.found),
      now,
    });
    if (holdCode) {
      if (holdCode === "follow_up_channel_not_email") {
        const reviewDetails = JSON.stringify({
          source: "scheduled_assessment_follow_up",
          assessment_event_id: row.assessment_event_id,
          hold_code: holdCode,
          requires_owner_review: true,
          ai_generated: false,
        });
        await env.DB.prepare(`INSERT OR IGNORE INTO activity_events
          (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
          VALUES (?, ?, ?, 'assessment_follow_up_owner_review',
            'Owner-scheduled phone follow-up held for owner review; no email was sent', ?, ?)`)
          .bind("assessment-follow-up-owner-review:" + row.assessment_event_id,
            row.enquiry_id, row.opportunity_id, reviewDetails, new Date(now).toISOString()).run();
      }
      held += 1;
      continue;
    }
    if (!inAssessmentSendWindow(now)) {
      deferred += 1;
      continue;
    }
    if (!env.LARK_APP_SECRET) {
      held += 1;
      continue;
    }
    const draft = assessmentFollowUpDraft(row);
    const requestId = "assessment-follow-up:" + row.assessment_event_id;
    const body = new TextEncoder().encode(withApprovedEmailSignature(draft.body));
    const bodyHash = hex(await crypto.subtle.digest("SHA-256", body));
    const granted = await env.DB.prepare("SELECT granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1").first();
    if (!String(granted?.granted_scopes ?? "").split(/\s+/).includes("mail:user_mailbox.message:send")) {
      held += 1;
      continue;
    }
    const token = await accessToken(env);
    const claim = await env.DB.prepare(`INSERT OR IGNORE INTO lark_mail_send_attempts
      (request_id, enquiry_id, recipient_email, purpose, subject, body_sha256, status)
      VALUES (?, ?, ?, 'service_response', ?, ?, 'sending')`)
      .bind(requestId, row.enquiry_id, row.email.trim().toLowerCase(), draft.subject, bodyHash).run();
    if (Number(claim.meta?.changes ?? 0) !== 1) continue;

    let providerSendStarted = false;
    try {
      const raw = [
        "From: mark@energywithmark.com.au",
        "To: " + row.email.trim().toLowerCase(),
        "Subject: " + draft.subject,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        encode64(body),
      ].join("\r\n");
      const headers = { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8", accept: "application/json" };
      const draftPayload = await larkJson(await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts", {
        method: "POST", headers,
        body: JSON.stringify({ raw: encode64url(new TextEncoder().encode(raw)) }),
      }));
      const draftId = draftPayload.data?.draft?.id ?? draftPayload.data?.draft?.draft_id ?? draftPayload.data?.draft_id;
      if (!draftId) throw new Error("follow_up_draft_not_confirmed");
      await env.DB.prepare(`UPDATE lark_mail_send_attempts SET provider_draft_id=?,
        updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'`).bind(draftId, requestId).run();
      providerSendStarted = true;
      const sentPayload = await larkJson(await fetch(`https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts/${encodeURIComponent(draftId)}/send`, {
        method: "POST", headers,
      }));
      const messageId = sentPayload.data?.message_id;
      if (!messageId) throw new Error("send_response_missing_message_id");
      const sentAt = new Date(now).toISOString();
      const eventDetails = JSON.stringify({
        source: "scheduled_assessment_follow_up",
        request_id: requestId,
        provider_message_id: messageId,
        assessment_event_id: row.assessment_event_id,
        promised_at: row.promised_at,
        contact_basis: "owner_set_assessment_follow_up_and_existing_email_permission",
      });
      await env.DB.batch([
        env.DB.prepare(`UPDATE lark_mail_send_attempts SET status='sent', provider_message_id=?,
          updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'`).bind(messageId, requestId),
        env.DB.prepare(`INSERT OR IGNORE INTO activity_events
          (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
          VALUES (?, ?, ?, 'assessment_follow_up_accepted',
            'Lark accepted the owner-scheduled assessment follow-up; Sent-folder confirmation is pending', ?, ?)`)
          .bind("assessment-follow-up-accepted:" + row.assessment_event_id, row.enquiry_id,
            row.opportunity_id, eventDetails, sentAt),
        env.DB.prepare(`UPDATE opportunities SET next_action='Review response to assessment follow-up',
          next_action_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND next_action_at=?`)
          .bind(sentAt, row.opportunity_id, row.next_action_at),
      ]);
      sent += 1;
    } catch (error) {
      const code = error instanceof Error ? error.message : "follow_up_send_failed";
      const safeCode = /^[a-z_]+_[a-z0-9_-]+$/i.test(code) ? code.slice(0, 48) : "follow_up_send_failed";
      await env.DB.prepare(`UPDATE lark_mail_send_attempts SET status='uncertain',
        updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'`).bind(requestId).run();
      console.error(providerSendStarted ? "assessment_follow_up_uncertain" : "assessment_follow_up_held", safeCode);
      if (providerSendStarted) uncertain += 1;
      else held += 1;
    }
  }
  return { eligible: candidates.results?.length ?? 0, accepted_by_lark: sent, held, deferred, uncertain };
}

export function proposalFollowUpHoldCode(row, { hasReply = false, hasBooking = false, now = new Date() } = {}) {
  if (typeof row?.sent_event_id !== "string" || !row.sent_event_id || typeof row?.sent_message_id !== "string" || !row.sent_message_id
      || !Number.isFinite(Date.parse(row?.sent_at ?? "")) || typeof row?.proposal_version !== "string" || !row.proposal_version) return "source_send_not_verified";
  if (Number(row?.do_not_contact) === 1) return "contact_suppressed";
  if (Number(row?.contact_consent) !== 1 || String(row?.contact_preference ?? "").toLowerCase() !== "email") return "email_permission_changed";
  if (typeof row?.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return "invalid_email";
  if (["closed", "closed_not_proceeding", "declined", "complete"].includes(String(row?.enquiry_status ?? "").toLowerCase())
      || ["closed", "declined", "accepted", "won"].includes(String(row?.opportunity_stage ?? "").toLowerCase())) return "proposal_no_longer_active";
  if (hasReply) return "customer_replied";
  if (hasBooking) return "booking_recorded";
  const due = Date.parse(row?.promised_at ?? "");
  if (!Number.isFinite(due) || !row?.owner_follow_up_updated_at || Date.parse(row.owner_follow_up_updated_at) <= Date.parse(row.sent_at ?? "")) return "owner_plan_missing";
  if (String(row?.next_action_at ?? "") !== String(row?.promised_at ?? "")) return "owner_plan_changed";
  const action = String(row?.owner_follow_up_action ?? "").toLowerCase();
  if (!/(proposal|follow.?up)/.test(action)) return "not_a_proposal_follow_up";
  if (due > new Date(now).getTime()) return "follow_up_not_due";
  if (typeof row?.valid_until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.valid_until)
      || row.valid_until <= melbourneDateKey(now)) return "proposal_expired_or_invalid";
  if (typeof row?.proposal_url !== "string" || !/^https:\/\/(?:[a-z0-9-]+\.)*opensolar\.com\//i.test(row.proposal_url)) return "proposal_link_unverified";
  return null;
}

export async function prepareProposalFollowUpReviews(env, now = new Date()) {
  const candidates = await env.DB.prepare(`SELECT sent.id AS sent_event_id, sent.enquiry_id, sent.opportunity_id,
      sent.occurred_at AS sent_at, json_extract(sent.details_json, '$.sent_message_id') AS sent_message_id,
      json_extract(sent.details_json, '$.proposal_version') AS proposal_version,
      json_extract(package_event.details_json, '$.proposal_url') AS proposal_url,
      json_extract(package_event.details_json, '$.valid_until') AS valid_until,
      e.name AS customer_name, e.email, e.contact_consent, e.contact_preference,
      e.status AS enquiry_status, o.stage AS opportunity_stage, o.next_action_at,
      p.do_not_contact,
      json_extract(owner.details_json, '$.next_action') AS owner_follow_up_action,
      json_extract(owner.details_json, '$.next_action_at') AS promised_at,
      owner.occurred_at AS owner_follow_up_updated_at
    FROM activity_events sent
    JOIN enquiries e ON e.id=sent.enquiry_id
    JOIN people p ON p.id=e.person_id
    JOIN opportunities o ON o.id=sent.opportunity_id
    JOIN activity_events package_event ON package_event.id=(
      SELECT pck.id FROM activity_events pck
      WHERE pck.enquiry_id=sent.enquiry_id AND pck.opportunity_id=sent.opportunity_id
        AND pck.event_type='proposal_lifecycle_recorded' AND json_valid(pck.details_json)
        AND json_extract(pck.details_json, '$.workflow')='proposal_lifecycle/v1'
        AND json_extract(pck.details_json, '$.action')='ready_to_send'
        AND json_extract(pck.details_json, '$.opensolar_project_id')=json_extract(sent.details_json, '$.opensolar_project_id')
        AND json_extract(pck.details_json, '$.proposal_version')=json_extract(sent.details_json, '$.proposal_version')
        AND pck.occurred_at<sent.occurred_at
      ORDER BY pck.occurred_at DESC LIMIT 1
    )
    JOIN activity_events owner ON owner.id=(
      SELECT x.id FROM activity_events x
      WHERE x.enquiry_id=sent.enquiry_id AND x.opportunity_id=sent.opportunity_id
        AND x.event_type='owner_follow_up_updated' AND x.occurred_at>sent.occurred_at
      ORDER BY x.occurred_at DESC LIMIT 1
    )
    WHERE sent.event_type='proposal_lifecycle_recorded'
      AND json_valid(sent.details_json)
      AND json_extract(sent.details_json, '$.workflow')='proposal_lifecycle/v1'
      AND json_extract(sent.details_json, '$.action')='sent_confirmed'
      AND o.next_action_at<=?
      AND NOT EXISTS (SELECT 1 FROM activity_events newer
        WHERE newer.enquiry_id=sent.enquiry_id AND newer.opportunity_id=sent.opportunity_id
          AND newer.event_type='proposal_lifecycle_recorded' AND json_valid(newer.details_json)
          AND json_extract(newer.details_json, '$.workflow')='proposal_lifecycle/v1'
          AND json_extract(newer.details_json, '$.proposal_version')=json_extract(sent.details_json, '$.proposal_version')
          AND json_extract(newer.details_json, '$.action') IN ('accepted','declined','deferred','expired')
          AND newer.occurred_at>=sent.occurred_at)
      AND NOT EXISTS (SELECT 1 FROM activity_events replacement
        WHERE replacement.enquiry_id=sent.enquiry_id AND replacement.opportunity_id=sent.opportunity_id
          AND replacement.event_type='proposal_lifecycle_recorded' AND json_valid(replacement.details_json)
          AND json_extract(replacement.details_json, '$.workflow')='proposal_lifecycle/v1'
          AND json_extract(replacement.details_json, '$.action')='ready_to_send'
          AND replacement.occurred_at>sent.occurred_at)
      AND NOT EXISTS (SELECT 1 FROM activity_events prepared
        WHERE prepared.id='proposal-follow-up-review:'||sent.id)
    ORDER BY o.next_action_at ASC LIMIT 10`).bind(new Date(now).toISOString()).all();

  let prepared = 0;
  let held = 0;
  for (const row of candidates.results ?? []) {
    const [inbound, booking] = await Promise.all([
      env.DB.prepare(`SELECT 1 AS found FROM lark_mail_messages
        WHERE enquiry_id=? AND folder_id='INBOX' AND received_at>=? LIMIT 1`)
        .bind(row.enquiry_id, row.sent_at).first(),
      env.DB.prepare(`SELECT 1 AS found FROM activity_events
        WHERE enquiry_id=? AND occurred_at>=?
          AND (lower(event_type) LIKE '%book%' OR lower(event_type) LIKE '%appointment%') LIMIT 1`)
        .bind(row.enquiry_id, row.sent_at).first(),
    ]);
    const holdCode = proposalFollowUpHoldCode(row, { hasReply: Boolean(inbound?.found), hasBooking: Boolean(booking?.found), now });
    if (holdCode) {
      held += 1;
      continue;
    }
    const firstName = String(row.customer_name ?? "").trim().split(/\s+/)[0] || "there";
    const version = String(row.proposal_version ?? "").trim();
    const sentDate = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", day: "numeric", month: "long", year: "numeric" }).format(new Date(row.sent_at));
    const subject = `Checking in on your solar proposal${version ? ` (${version})` : ""}`;
    const body = `Hi ${firstName},\n\nI wanted to check in about the proposal we sent on ${sentDate}${version ? `, version ${version}` : ""}. You can review it here: ${row.proposal_url}\n\nIf you have questions or would like to discuss a change, just reply and I will help. There is no pressure to proceed, and receiving a proposal does not oblige you to buy. If you would prefer more time or no further follow-up, please let me know.\n\nKind regards,\nMark`;
    const preparedAt = new Date(now).toISOString();
    const details = JSON.stringify({
      source: "scheduled_proposal_follow_up",
      sent_event_id: row.sent_event_id,
      sent_message_id: row.sent_message_id,
      proposal_version: version,
      proposal_url: row.proposal_url,
      valid_until: row.valid_until,
      promised_at: row.promised_at,
      owner_follow_up_action: row.owner_follow_up_action,
      subject,
      note: `Owner-review email draft (not sent)\nTo: ${row.email}\nSubject: ${subject}\n\n${body}`,
      requires_owner_review: true,
      ai_generated: false,
    });
    const nextAction = "Review proposal follow-up draft; send manually or change timing";
    const result = await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO activity_events
        (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
        VALUES (?, ?, ?, 'proposal_follow_up_prepared',
          'Prepared a contextual proposal follow-up draft for owner review; no email was sent', ?, ?)`)
        .bind(`proposal-follow-up-review:${row.sent_event_id}`, row.enquiry_id, row.opportunity_id, details, preparedAt),
      env.DB.prepare(`UPDATE opportunities SET next_action=?, next_action_at=?, updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND next_action_at=? AND next_action_at<=?`)
        .bind(nextAction, preparedAt, row.opportunity_id, row.next_action_at, new Date(now).toISOString()),
    ]);
    if (Number(result?.[0]?.meta?.changes ?? 0) === 1) prepared += 1;
  }
  return { eligible: candidates.results?.length ?? 0, owner_review_drafts: prepared, held };
}

function aftercareCalendarDate(dateOnly, daysToAdd) {
  if (typeof dateOnly !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return null;
  const day = new Date(dateOnly + "T00:00:00Z");
  if (!Number.isFinite(day.getTime())) return null;
  day.setUTCDate(day.getUTCDate() + daysToAdd);
  return day.toISOString().slice(0, 10);
}
function melbourneLocalIso(dateOnly, hour) {
  const [year, month, day] = dateOnly.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, 0);
  let guess = target;
  for (let i = 0; i < 2; i += 1) {
    const p = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(guess));
    const local = Date.UTC(Number(p.find(x => x.type === "year")?.value), Number(p.find(x => x.type === "month")?.value)-1, Number(p.find(x => x.type === "day")?.value), Number(p.find(x => x.type === "hour")?.value), Number(p.find(x => x.type === "minute")?.value));
    guess += target - local;
  }
  return new Date(guess);
}
function aftercareEmail(row, touch, reason = "") {
  const firstName = String(row.name || "").replace(/[\r\n\u0000-\u001f]/g, " ").trim().split(/\s+/)[0] || "there";
  const date = String(row.installation_date || "");
  if (touch === 5) return {
    subject: "How is your new energy system going?",
    body: "Hi " + firstName + ",\n\nI wanted to check how things have been going since the installation you confirmed was completed on " + date + ". Do you have any questions about getting started or understanding the early results? Reply here and I will help with the next step.\n\nFor equipment, electrical, commissioning, export-metering, warranty or safety matters, please contact Class A Energy Solutions so the qualified installer can assist. I did not install the system or receive live monitoring data.\n\nRegards,\nMark\nEnergy With Mark",
  };
  if (touch === 30) return {
    subject: "A first-bill check-in",
    body: "Hi " + firstName + ",\n\nIf your first electricity bill after the installation has arrived, I can help you understand what changed and what may still need checking. Bills can cover different dates, and early results vary with weather, usage and meter changes; one bill is not a performance guarantee.\n\nFor monitoring-app access or an equipment, electrical, commissioning, export-metering or warranty issue, please contact Class A Energy Solutions. Reply here if you would like help reviewing the bill.\n\nRegards,\nMark\nEnergy With Mark",
  };
  const prompts = {
    system_use: ["A quick check-in on your system", "I’m checking in because we noted that some help using your energy system would be useful. If you still have questions, reply and I can help with the next step. For equipment, electrical, commissioning or warranty matters, please contact Class A Energy Solutions."],
    bill_review: ["Would a bill review still help?", "I’m checking in because you asked about help reviewing a future electricity bill. If you would still like that, reply with a secure way to share it; please do not send account passwords or payment details. I will only review it if your bill-storage permission covers that use."],
    warranty_reminder: ["A service reminder you asked us to note", "I’m checking in about the service reminder recorded for your system. Please confirm the current status with Class A Energy Solutions or the relevant manufacturer; this note is not a warranty determination."],
    changed_load: ["Your energy needs", "You previously mentioned that your energy needs may change. If you would like to discuss that now, reply and I can help arrange a no-pressure conversation. No equipment or financial recommendation is made in this message."],
    ev_battery_interest: ["Your EV or battery question", "You previously asked about EV or battery options. If you would still like to discuss them, reply and I can help with a no-pressure next step. This message does not make an equipment or savings recommendation."],
    property_expansion: ["Your property plans", "You previously mentioned a possible property expansion. If you would like to revisit its energy implications, reply and I can help arrange a conversation. No technical design or financial recommendation is made here."],
  };
  const [subject, content] = prompts[reason] || prompts.system_use;
  return { subject, body: "Hi " + firstName + ",\n\n" + content + "\n\nRegards,\nMark\nEnergy With Mark" };
}
export async function processInstallationAftercare(env, now = new Date()) {
  const holdEvent = (row, requestId, code) => env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'installation_aftercare_held','Installation aftercare contact held for owner review; no message was sent',?,?)")
    .bind("aftercare-hold:" + requestId, row.enquiry_id, row.opportunity_id, JSON.stringify({ request_id: requestId, code, source: "scheduled_installation_aftercare" }), now.toISOString()).run();
  const milestones = await env.DB.prepare("SELECT a.id AS milestone_id,a.enquiry_id,a.opportunity_id,a.details_json,a.occurred_at,e.name,e.email,e.contact_consent,e.contact_preference,e.marketing_consent,e.status AS enquiry_status,p.do_not_contact FROM activity_events a JOIN enquiries e ON e.id=a.enquiry_id JOIN people p ON p.id=e.person_id WHERE a.event_type='project_milestone_recorded' ORDER BY a.occurred_at DESC,a.id DESC LIMIT 300").all();
  let eligible = 0, sent = 0, held = 0, deferred = 0, uncertain = 0;
  for (const row of milestones.results ?? []) {
    let m;
    try { m = JSON.parse(row.details_json || ""); } catch { continue; }
    if (m?.workflow !== "project_milestone/v1" || m?.action !== "installation_outcome_confirmed"
      || !["completed", "completed_with_issues"].includes(String(m?.outcome)) || !m.opensolar_project_id || !m.proposal_version) continue;
    const installDate = String(m.event_date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(installDate)) continue;
    const history = await env.DB.prepare("SELECT id,details_json,occurred_at FROM activity_events WHERE enquiry_id=? AND event_type='project_milestone_recorded' ORDER BY occurred_at ASC,id ASC LIMIT 300").bind(row.enquiry_id).all();
    const sameProject = (history.results ?? []).flatMap(item => {
      try {
        const d = JSON.parse(item.details_json || "");
        return d?.workflow === "project_milestone/v1" && d.opensolar_project_id === m.opensolar_project_id
          && d.proposal_version === m.proposal_version ? [{ id: item.id, at: item.occurred_at, ...d }] : [];
      } catch { return []; }
    });
    const confirmedAftercare = sameProject.some(item => item.action === "installation_confirmed" && item.outcome === "completed");
    if (m.outcome === "completed_with_issues" && !confirmedAftercare) continue;
    const laterThan = item => String(item.at) > String(row.occurred_at)
      || (String(item.at) === String(row.occurred_at) && String(item.id) > String(row.milestone_id));
    const superseded = sameProject.some(item => laterThan(item) && item.action === "installation_outcome_confirmed");
    if (superseded) continue;
    const unresolved = new Set();
    let cancelled = false;
    for (const item of sameProject) {
      if (["project_cancellation_recorded", "project_dispute_recorded", "project_variation_referred", "installer_issue_referred"].includes(String(item.action))) {
        unresolved.add(String(item.id));
        if (item.action === "project_cancellation_recorded") cancelled = true;
      } else if (item.action === "project_exception_resolved" && item.resolves_event_id) {
        unresolved.delete(String(item.resolves_event_id));
      }
    }
    const projectException = cancelled || unresolved.size > 0;
    const carePlans = sameProject.filter(item => item.action === "long_term_care_follow_up_recorded"
      && ["180_days", "365_days"].includes(String(item.care_horizon))
      && ["system_use", "bill_review", "warranty_reminder", "changed_load", "ev_battery_interest", "property_expansion"].includes(String(item.care_reason)));
    const reviewPlan = sameProject.filter(item => item.action === "customer_review_request_ready_recorded"
      && typeof item.review_destination_url === "string"
      && /^\d{4}-\d{2}-\d{2}$/.test(String(item.event_date || ""))
      && String(item.event_date) >= installDate
      && String(item.evidence_reference || "").startsWith("Lark:")
      && item.owner_confirmed === true).at(-1) ?? null;
    const reply = await env.DB.prepare("SELECT received_at FROM lark_mail_messages WHERE enquiry_id=? AND folder_id='INBOX' AND received_at>? ORDER BY received_at DESC LIMIT 1").bind(row.enquiry_id,row.occurred_at).first();
    const baseContactDenied = Number(row.contact_consent)!==1 || Number(row.do_not_contact)===1 || row.contact_preference!=="email" || !row.email || ["closed","closed_not_proceeding","declined"].includes(String(row.enquiry_status||"").toLowerCase());
    const denied = baseContactDenied || Boolean(reply?.received_at) || projectException;
    const touches = [{ days: 5, reason: "" }, { days: 30, reason: "" },
      ...carePlans.map(plan => ({ days: plan.care_horizon === "180_days" ? 180 : 365, reason: String(plan.care_reason) })),
      ...(reviewPlan ? [{ days: 35, reason: "honest_review", review_url: String(reviewPlan.review_destination_url), planned_at: String(reviewPlan.at) },
        { days: 90, reason: "referral" }] : [])];
    for (const touchPlan of touches) {
      const touch = touchPlan.days;
      const dateOnly=aftercareCalendarDate(installDate,touch); if(!dateOnly) continue;
      if(now.getTime()<melbourneLocalIso(dateOnly,10).getTime()) continue;
      const requestId="aftercare:"+row.milestone_id+":"+touch+"d";
      const prior=await env.DB.prepare("SELECT status FROM lark_mail_send_attempts WHERE request_id=? LIMIT 1").bind(requestId).first();
      if(prior) continue;
      const reviewTouch = touch === 35;
      const referralTouch = touch === 90 && touchPlan.reason === "referral";
      const planMissing = (touch > 30 && !reviewTouch && !referralTouch && !carePlans.some(plan => (plan.care_horizon === "180_days" ? 180 : 365) === touch))
        || (reviewTouch && !reviewPlan);
      const marketingReason = ["changed_load", "ev_battery_interest", "property_expansion", "honest_review", "referral"].includes(touchPlan.reason);
      const marketingDenied = marketingReason && Number(row.marketing_consent) !== 1;
      const reviewReplyHold = reviewTouch && Boolean(reply?.received_at)
        && (!reviewPlan || String(reply.received_at) >= reviewPlan.planned_at);
      const referralReplyHold = referralTouch && Boolean(reply?.received_at)
        && (!reviewPlan || String(reply.received_at) >= reviewPlan.planned_at);
      const blocked = reviewTouch
        ? baseContactDenied || projectException || reviewReplyHold
        : referralTouch
          ? baseContactDenied || projectException || referralReplyHold
          : denied;
      if(blocked || planMissing || marketingDenied){
        const code = (reply?.received_at && (!reviewTouch || reviewReplyHold)) ? "customer_replied" : projectException ? "project_exception_needs_owner_review"
          : marketingDenied ? "marketing_permission_missing" : planMissing ? "owner_care_reason_missing"
          : "contact_permission_or_channel_unavailable";
        await holdEvent(row,requestId,code); held++; continue;
      }
      if(!inAssessmentSendWindow(now)){ deferred++; continue; }
      eligible++;
      if(!env.LARK_APP_SECRET){ await holdEvent(row,requestId,"mailbox_unavailable"); held++; continue; }
      const firstName = String(row.name || "there").replace(/[\r\n\u0000-\u001f]/g, " ").trim().split(/\s+/)[0] || "there";
      const draft = reviewTouch ? {
        subject: "Would you share an honest review?",
        body: "Hi " + firstName + ",\n\nThank you for sharing your installation experience with us. If you wish, you can leave an honest review here: " + touchPlan.review_url + "\n\nPlease share your genuine experience, positive or otherwise. There is no reward or obligation, and receiving this message does not mean everything went perfectly. For installation, equipment, warranty or safety issues, please contact Class A Energy Solutions. If someone you know independently wants free energy advice, you may share https://energywithmark.com.au so they can contact me directly; please do not send anyone's personal details without their permission. Reply STOP if you do not want further email contact.\n\nRegards,\nMark\nEnergy With Mark",
      } : referralTouch ? {
        subject: "Know someone who would value independent energy advice?",
        body: "Hi " + firstName + ",\n\nIf someone you know is independently looking for solar, batteries or energy advice, you are welcome to share this link so they can contact Mark directly: https://energywithmark.com.au/\n\nPlease do not send anyone's name or contact details without their permission. There is no referral reward or obligation.\n\nRegards,\nMark\nEnergy With Mark",
      } : aftercareEmail({...row,installation_date:installDate},touch,touchPlan.reason);
      const body=new TextEncoder().encode(withApprovedEmailSignature(draft.body));
      const bodyHash=hex(await crypto.subtle.digest("SHA-256",body));
      const granted=await env.DB.prepare("SELECT granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1").first();
      if(!String(granted?.granted_scopes||"").split(/\s+/).includes("mail:user_mailbox.message:send")){ await holdEvent(row,requestId,"send_scope_missing"); held++; continue; }
      const claim=await env.DB.prepare("INSERT OR IGNORE INTO lark_mail_send_attempts (request_id,enquiry_id,recipient_email,purpose,subject,body_sha256,status) VALUES (?,?,?,'service_response',?,?,'sending')")
        .bind(requestId,row.enquiry_id,String(row.email).trim().toLowerCase(),draft.subject,bodyHash).run();
      if(Number(claim.meta?.changes??0)!==1) continue;
      let providerSendStarted=false;
      try {
        const token=await accessToken(env);
        const raw=["From: mark@energywithmark.com.au","To: "+String(row.email).trim().toLowerCase(),"Subject: "+draft.subject,"MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",encode64(body)].join("\r\n");
        const headers={authorization:"Bearer "+token,"content-type":"application/json; charset=utf-8",accept:"application/json"};
        const dp=await larkJson(await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts",{method:"POST",headers,body:JSON.stringify({raw:encode64url(new TextEncoder().encode(raw))})}));
        const draftId=dp.data?.draft?.id??dp.data?.draft?.draft_id??dp.data?.draft_id;
        if(!draftId) throw new Error("aftercare_draft_not_confirmed");
        await env.DB.prepare("UPDATE lark_mail_send_attempts SET provider_draft_id=?,updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'").bind(draftId,requestId).run();
        providerSendStarted=true;
        const sp=await larkJson(await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/drafts/"+encodeURIComponent(draftId)+"/send",{method:"POST",headers}));
        const messageId=sp.data?.message_id; if(!messageId) throw new Error("send_response_missing_message_id");
        const sentAt=now.toISOString();
        const eventDetails=JSON.stringify({source:"scheduled_installation_aftercare",request_id:requestId,provider_message_id:messageId,opensolar_project_id:m.opensolar_project_id,proposal_version:m.proposal_version,touch_day:touch,installation_date:installDate,contact_basis:"owner_confirmed_installation_and_existing_service_permission",customer_contacted:true,status:"accepted_by_lark"});
        await env.DB.batch([
          env.DB.prepare("UPDATE lark_mail_send_attempts SET status='sent',provider_message_id=?,updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'").bind(messageId,requestId),
          env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'installation_aftercare_accepted','Lark accepted the owner-authorized installation aftercare check-in; Sent-folder confirmation is pending',?,?)").bind("aftercare-accepted:"+row.milestone_id+":"+touch+"d",row.enquiry_id,row.opportunity_id,eventDetails,sentAt),
        ]);
        sent++;
      } catch(error) {
        const code=error instanceof Error?error.message:"aftercare_send_failed";
        const safeCode=/^[a-z_]+_[a-z0-9_-]+$/i.test(code)?code.slice(0,48):"aftercare_send_failed";
        await env.DB.prepare("UPDATE lark_mail_send_attempts SET status='uncertain',updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status='sending'").bind(requestId).run();
        console.error(providerSendStarted?"installation_aftercare_uncertain":"installation_aftercare_held",safeCode);
        if(providerSendStarted) uncertain++; else held++;
      }
    }
  }
  return {eligible,accepted_by_lark:sent,held,deferred,uncertain};
}

// Privacy-safe, read-only-reportable IMAP run result. One small D1 upsert
// per existing Cron; no message content, recipient, sender, UID or secret.
// A failed diagnostic write must never change mailbox or outbound decisions.
async function recordImapRunState(db,state){
  if(!db?.prepare||!/^(?:ok|error):[a-z0-9_]{3,80}$/.test(state))return;
  try{
    await db.prepare(`INSERT INTO lark_mail_folder_sync_state
      (folder_id,page_token,backfill_complete,updated_at)
      VALUES ('IMAP:RUN_STATUS',?,0,CURRENT_TIMESTAMP)
      ON CONFLICT(folder_id) DO UPDATE SET page_token=excluded.page_token,
       backfill_complete=0,updated_at=CURRENT_TIMESTAMP`).bind(state).run();
  }catch{/* Optional operational reporting cannot affect SMTP readiness. */}
}

// The new SMTP and IMAP transport is a separate, guarded stage of the same
// existing 15-minute Cron. An old Lark API exception must never prevent its
// read-only diagnostics from running, and the global sender switch remains
// authoritative for ALL customer/prospect outbound mail.
async function runIndependentMailTransport(env,stages){
  // Run inbound IMAP independently of Lark's developer API quota. This is
  // read-only mailbox access and CRM reconciliation, NEVER sending authority.
  let imapInboundReady=false;
  if(env?.EWM_IMAP_INBOUND_ENABLED==="true"){
    try{
      const {connect}=await import("cloudflare:sockets");
      const inbound=await runImapInboundReconciliation(env,{connect,now:new Date()});
      imapInboundReady=inbound.ready===true;
      stages.imap_inbound=safeStageOutcome("imap_inbound",inbound);
      await recordImapRunState(env.DB,"ok:"+String(inbound.status||"unverified"));
      console.log("ewm_imap_inbound_reconciliation",JSON.stringify({
       status:inbound.status,ready:inbound.ready,processed:inbound.processed,
       replies:inbound.replies||0,bounces:inbound.bounces||0,remaining:inbound.remaining||0}));
    }catch(error){
      const failed=imapSafeFailure(error);
      stages.imap_inbound=safeStageOutcome("imap_inbound",failed);
      await recordImapRunState(env.DB,"error:"+String(failed.status||"unverified"));
      console.error("ewm_imap_inbound_blocked",safeInfrastructureFailure(error));
    }
  }else{
    stages.imap_inbound=safeStageOutcome("imap_inbound",{status:"disabled",ready:false});
  }
  // Authentication-only SMTP probe. This never issues MAIL FROM, RCPT TO,
  // DATA, or a recipient send; it is not outreach activation authority.
  if(env?.EWM_SMTP_AUTH_PROBE_ENABLED==="true"){
    try{
      const {connect}=await import("cloudflare:sockets");
      const auth=await runSmtpAuthProbe(env,{connect,now:new Date()});
      const diagnostic={status:auth.status,authenticated:auth.authenticated===true};
      stages.smtp_auth_probe=safeStageOutcome("smtp_auth_probe",diagnostic);
      console.log("ewm_smtp_auth_probe",JSON.stringify(diagnostic));
    }catch(error){
      stages.smtp_auth_probe=safeStageOutcome("smtp_auth_probe",{status:"verification_failed"});
      console.error("ewm_smtp_auth_probe_failed",safeInfrastructureFailure(error));
    }
  }
  // SMTP prospect outreach remains independent of exhausted developer API
  // polling, but now REQUIRES successfully reconciled inbound IMAP this run.
  if(env?.EWM_OUTREACH_TRANSPORT==="smtp"){
    try{
      const smtpRun=await runScheduledAcquisitionOutreach(env,new Date(),false,imapInboundReady);
      stages.acquisition_outreach=safeStageOutcome("acquisition_outreach",smtpRun);
      console.log("ewm_smtp_acquisition_outreach_run",JSON.stringify(smtpRun));
    }catch(error){
      stages.acquisition_outreach=safeStageOutcome("acquisition_outreach",{status:"smtp_blocked",attempted:0});
      console.error("ewm_smtp_acquisition_outreach_failed",safeInfrastructureFailure(error));
    }
  }
}

async function scheduledSync(env) {
  const stages={};
  let currentSentHistoryReady=false;
  let mailStatus="ok";
  // Native expert roles own durable CRM jobs, not outbound sending authority.
  // Run independently of Lark, customer actions and social publishing.
  const nativeWork=runNativeAgents(env)
    .then(result=>{stages.native_agents=safeStageOutcome("native_agents",result);console.log("ewm_native_agents_run",JSON.stringify(result));})
    .catch(error=>{stages.native_agents=stageFailed("native_agents");
      console.error("ewm_native_agents_failed",safeInfrastructureFailure(error));});
  // The monitor starts as soon as native agents finish, not after Lark mail sync.
  const nativeWatchdog=nativeWork
    .then(()=>inspectNativeScheduleHealth(env,new Date()))
    .then(result=>console.log("ewm_native_schedule_watchdog",JSON.stringify(result)))
    .catch(error=>console.error("ewm_native_schedule_watchdog_failed",safeInfrastructureFailure(error)));

  // Keep Studio HELD source registration independent of Lark/mail availability.
  // It never transfers media bytes, approves creative or publishes posts.
  // Private owner research: import small, idempotent, RESEARCH-ONLY batches.
  // This must work even when Lark OAuth is unavailable.
  const firstSixSeed=(shouldRunFirstSixConsentSeed(new Date())
    ? runFirstSixConsentSeed(env)
    : Promise.resolve({status:"fixed_source_seed_not_due",marketing_sent:0}))
    .then(result=>console.log("ewm_first_six_source_scoped_review",JSON.stringify(result)))
    .catch(error=>console.error("ewm_first_six_source_scoped_review_failed",safeInfrastructureFailure(error)));
  const ownerResearchImport=runOwnerResearchSeed(env)
    .then(result=>{stages.research_intake=safeStageOutcome("research_intake",result);console.log("ewm_owner_research_intake",JSON.stringify(result));})
    .catch(error=>{stages.research_intake=stageFailed("research_intake");
      console.error("ewm_owner_research_intake_failed",safeInfrastructureFailure(error));});
  const studioIntake=runScheduledStudioHeldIntake(env)
    .then(result=>{stages.studio_source_intake=safeStageOutcome("studio_source_intake",result);console.log("ewm_studio_held_intake_run",JSON.stringify(result));})
    .catch(error=>{stages.studio_source_intake=stageFailed("studio_source_intake");
      console.error("ewm_studio_held_intake_failed",safeInfrastructureFailure(error));});
  // Process the newly received Lark transfer in the SAME scheduled run,
  // rather than making a completed post wait for a second cron cycle.
  let inboxReady;
  const inboxAttemptFinished=new Promise(resolve=>{inboxReady=resolve;});
  const finishedPosts=Promise.all([studioIntake,inboxAttemptFinished])
    .then(()=>runFinishedPostIntake(env))
    .then(result=>{stages.finished_posts=safeStageOutcome("finished_posts",result);console.log("ewm_finished_posts_automatic_owner_review",JSON.stringify(result));})
    .catch(error=>{stages.finished_posts=stageFailed("finished_posts");
      console.error("ewm_finished_posts_automatic_owner_review_failed",safeInfrastructureFailure(error));});
  // Reconcile exact connected-provider results returned through the same
  // private Lark transfer. This updates only reported scheduling evidence;
  // it never calls a platform or grants owner approval.
  const scheduleEvidence=inboxAttemptFinished
    .then(()=>runSocialScheduleEvidenceIntake(env))
    .then(result=>{stages.social_schedule_evidence=safeStageOutcome("social_schedule_evidence",result);
      console.log("ewm_social_schedule_evidence_intake",JSON.stringify(result));})
    .catch(error=>{stages.social_schedule_evidence=stageFailed("social_schedule_evidence");
      console.error("ewm_social_schedule_evidence_failed",safeInfrastructureFailure(error));});
  const publishingQueue=Promise.all([finishedPosts,scheduleEvidence]).then(()=>runSocialProductionManager(env))
    .then(result=>{stages.social_production=safeStageOutcome("social_production",result);console.log("ewm_social_production_manager_run",JSON.stringify(result));})
    .catch(error=>{stages.social_production=stageFailed("social_production");
      console.error("ewm_social_production_manager_failed",safeInfrastructureFailure(error));});
  try {
    // Continue non-mail Worker work on all 15-minute slots, but control Lark calls.
    // Do not send or mark Sent history verified when mail polling is not due.
    if(!larkPollDue(new Date())){
      stages.mail_inbox=safeStageOutcome("mail_inbox",{status:"poll_not_due"});
      stages.sent_history=safeStageOutcome("sent_history",{status:"not_verified"});
      stages.acquisition_outreach=safeStageOutcome("acquisition_outreach",{status:"poll_not_due",attempted:0,accepted_by_lark:0});
      throw new Error("mail_poll_not_due");
    }
    const quota=await quotaCheck(env.DB,new Date());
    if(quota.blocked){
      stages.mail_inbox=safeStageOutcome("mail_inbox",{status:"lark_quota_backoff"});
      stages.sent_history=safeStageOutcome("sent_history",{status:"not_verified"});
      stages.acquisition_outreach=safeStageOutcome("acquisition_outreach",{status:"lark_quota_backoff",attempted:0,accepted_by_lark:0});
      throw new Error("lark_quota_backoff");
    }
    const result = await syncInbox(env);
    inboxReady();
    stages.mail_inbox=safeStageOutcome("mail_inbox",result);
    console.log("ewm_follow_up_sync_ok", JSON.stringify(result));
    const deliveries = await processAssessmentDeliveryQueue(env);
    stages.assessment_delivery=safeStageOutcome("assessment_delivery",deliveries);
    console.log("ewm_assessment_delivery_run", JSON.stringify(deliveries));
    const sentSync = await syncSentMessages(env);
    currentSentHistoryReady=sentSync.backfill_complete===true;
    stages.sent_history=safeStageOutcome("sent_history",sentSync);
    console.log("ewm_follow_up_sent_history_sync", JSON.stringify(sentSync));
    const followUps = await processAssessmentFollowUps(env, new Date(), { sentHistoryReady: sentSync.backfill_complete });
    stages.customer_followups=safeStageOutcome("customer_followups",followUps);
    console.log("ewm_assessment_follow_up_run", JSON.stringify(followUps));
    const installationAftercare = await processInstallationAftercare(env);
    stages.aftercare=safeStageOutcome("aftercare",installationAftercare);
    console.log("ewm_installation_aftercare_run", JSON.stringify(installationAftercare));
    const proposalFollowUps = await prepareProposalFollowUpReviews(env);
    stages.proposal_followups=safeStageOutcome("proposal_followups",proposalFollowUps);
    console.log("ewm_proposal_follow_up_review_run", JSON.stringify(proposalFollowUps));
    if(env?.EWM_OUTREACH_TRANSPORT!=="smtp"){
      const acquisitionOutreach = await runScheduledAcquisitionOutreach(env, new Date(), sentSync.backfill_complete === true);
      stages.acquisition_outreach=safeStageOutcome("acquisition_outreach",acquisitionOutreach);
      console.log("ewm_acquisition_outreach_run", JSON.stringify(acquisitionOutreach));
    }
  } catch (error) {
    const code = error instanceof Error ? error.message : "sync_failed";
    const safeCode = /^[a-z_]+_[a-z0-9_-]+$/i.test(code) ? code.slice(0, 48) : "sync_failed";
    const failureState = classifyScheduledMailFailure(safeCode);
    try {
      if (failureState === "reauthorization_required") {
        await env.DB.prepare(`UPDATE lark_mail_connection SET status='reauthorization_required',
          last_error_code=?, updated_at=CURRENT_TIMESTAMP WHERE id=1`).bind(safeCode).run();
      } else if (failureState !== "deferred" && safeCode !== "lark_quota_backoff") {
        // Preserve the ORIGINAL provider quota error and its timestamp for the circuit breaker.
        await env.DB.prepare(`UPDATE lark_mail_connection SET last_error_code=?,
          updated_at=CURRENT_TIMESTAMP WHERE id=1`).bind(safeCode).run();
      }
    } catch { /* Best-effort status only; never log token or message contents. */ }
    console.error("ewm_follow_up_sync_failed", safeCode);
    if (failureState === "failed") {
      mailStatus = "failed";
      throw new Error(safeCode);
    }
    mailStatus = failureState;
  } finally {
    inboxReady(); // Release the queued finished-post intake even if Lark failed.
    // Run IMAP/SMTP diagnostics even if a legacy Lark stage failed or threw.
    // Each stage is guarded, and outbound remains prohibited while disabled.
    await runIndependentMailTransport(env,stages);
    // Even a failed inbox sync must not prevent safe, source-only Studio intake.
    await Promise.all([studioIntake,finishedPosts,scheduleEvidence,publishingQueue]);
    await ownerResearchImport;
    await firstSixSeed;
    // Reuse the current approved Game On scope and checked official-source facts.
    // Draft-only recovery, once per hour, independent of the exhausted Lark API.
    // Never call provider send; old generic drafts are held only after matching new release.
    if(new Date().getUTCMinutes()===0){
      try{
        const recovered=await recoverReviewedClubsForGameOn(env,new Date());
        console.log("ewm_gameon_verified_club_recovery",JSON.stringify(recovered));
      }catch(error){console.error("ewm_gameon_verified_club_recovery_failed",safeInfrastructureFailure(error));}
    }
    if(currentSentHistoryReady){
      try{
        const firstCampaign=await prepareFirstCampaignSamples(env,new Date());
        console.log("ewm_first_campaign_sample_preparation",JSON.stringify(firstCampaign));
      }catch(error){
        console.error("ewm_first_campaign_sample_preparation_held",safeInfrastructureFailure(error));
      }
    }

    // Only replenish a campaign after this run independently confirmed Lark
    // Sent history; the very next Cron may send, after live suppression checks.
    if(currentSentHistoryReady){
      try{
        const renewal=await prepareApprovedCampaignDrafts(env,new Date());
        console.log("ewm_approved_campaign_replenishment",JSON.stringify(renewal));
      }catch(error){
        console.error("ewm_approved_campaign_replenishment_held",safeInfrastructureFailure(error));
      }
    }
    await nativeWork;
    await nativeWatchdog;
  }
  const summary = { mail_status: mailStatus,stages };
  console.log("ewm_scheduled_run_summary", JSON.stringify(summary));
  return summary;
}

export async function runScheduledAcquisitionOutreach(env, now = new Date(), sentHistoryReady = false, imapInboundReady = false) {
  if (env?.ACQUISITION_OUTREACH_ENABLED !== "true") {
    return { status: "disabled", attempted: 0, accepted_by_lark: 0, held: 0, deferred: 0, uncertain: 0 };
  }
  const smtpMode=env?.EWM_OUTREACH_TRANSPORT==="smtp";
  if (smtpMode && (env?.EWM_IMAP_INBOUND_ENABLED!=="true"||imapInboundReady!==true)) {
    return {status:"smtp_inbound_not_reconciled",attempted:0,accepted_by_lark:0,held:0,deferred:0,uncertain:0};
  }
  if (sentHistoryReady !== true && !smtpMode) {
    return { status: "sent_history_incomplete", attempted: 0, accepted_by_lark: 0, held: 0, deferred: 0, uncertain: 0 };
  }
  return processAcquisitionOutreach(env,now,smtpMode?
    {transport:"smtp",encode64}:{accessToken,larkJson,encode64,encode64url});
}

const REQUIRED_FOLLOW_UP_TABLES = [
  "enquiries",
  "people",
  "opportunities",
  "activity_events",
  "lark_mail_connection",
  "lark_mail_messages",
  "lark_mail_folder_sync_state",
];

export async function healthResponse(env) {
  const service = "energy-with-mark-follow-up";
  if (!env?.DB?.prepare) {
    return Response.json(
      { service, status: "unhealthy", database: "unavailable", schema: "unknown" },
      { status: 503, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } },
    );
  }
  try {
    const placeholders = REQUIRED_FOLLOW_UP_TABLES.map(() => "?").join(", ");
    const result = await env.DB.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${placeholders})`,
    ).bind(...REQUIRED_FOLLOW_UP_TABLES).all();
    const actual = new Set((result.results ?? []).map(row => row.name));
    if (REQUIRED_FOLLOW_UP_TABLES.some(name => !actual.has(name))) {
      return Response.json(
        { service, status: "schema_not_ready", database: "reachable", schema: "incomplete" },
        { status: 503, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } },
      );
    }
    return Response.json(
      { service, status: "scheduled-worker", database: "reachable", schema: "follow_up_ready" },
      { headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } },
    );
  } catch {
    return Response.json(
      { service, status: "unhealthy", database: "unavailable", schema: "unknown" },
      { status: 503, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } },
    );
  }
}

export default {
  async scheduled(_event, env, ctx) {
    // Even if manually invoked against a Preview, do not run customer follow-ups.
    if (isIsolatedPreviewWorker(env)) return;
    // Reuse the EXISTING 15-minute Cron; run read-only assurance at minute 00
    // UTC, in parallel with follow-ups, independent of Lark and D1 availability.
    // Max 3 public HTTP probes + 1 R2 read/write, 0 assurance D1 queries.
    if(isAssuranceSlot(_event))ctx.waitUntil(
      runHourlyOperationalAssurance(env,new Date(_event.scheduledTime))
        .then(report=>console.log("ewm_operational_assurance_hourly",JSON.stringify(report)))
        .catch(error=>console.error("ewm_operational_assurance_failed",safeInfrastructureFailure(error)))
    );
    // Owner-approved 30-day social/video plan: reuse this EXISTING cron.
    // One small R2 check per day, independent of D1, Lark and providers.
    // Never publishes content or writes approval / provider receipt records.
    const scheduledInstant=new Date(_event.scheduledTime);
    // First-party email signal retention: remove raw token mappings and daily
    // events after 90 days. One bounded cleanup at 03:00 Melbourne time.
    const retentionTime=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
      timeZone:"Australia/Melbourne",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
    }).formatToParts(scheduledInstant).map(p=>[p.type,p.value]));
    if(retentionTime.hour==="03"&&retentionTime.minute==="00")ctx.waitUntil(
      (async()=>{
        // Remove child signals even if a mail privacy proxy fetched a 90+-day-old
        // message yesterday; otherwise the foreign key blocks expiry of its token.
        await env.DB.prepare("DELETE FROM acquisition_message_engagement_events WHERE "+
          "datetime(occurred_at)<datetime('now','-90 days') OR token_hash IN "+
          "(SELECT token_hash FROM acquisition_message_tracking WHERE datetime(created_at)<datetime('now','-90 days'))").run();
        await env.DB.prepare("DELETE FROM acquisition_message_tracking WHERE datetime(created_at)<datetime('now','-90 days')").run();
      })().catch(()=>console.error("ewm_engagement_retention_deferred"))
    );
    if(scheduledInstant.getUTCHours()===0 && scheduledInstant.getUTCMinutes()===0){
      ctx.waitUntil(refreshNativeCalendar(env,scheduledInstant)
        .then(result=>console.log("ewm_native_content_calendar_refresh",JSON.stringify({
          checked_on:result.checked_on,period_start:result.period.start,
          next_due:result.period.next_due,next_created:result.next_created
        })))
        .catch(error=>console.error("ewm_native_content_calendar_failed",
          safeInfrastructureFailure(error))));
    }
    const actualWork=scheduledSync(env);
    ctx.waitUntil(actualWork);
    // Only after actual scheduled work resolves, preserve its ALREADY returned
    // outcomes once/hour. No second send, import, provider check or D1 scan.
    if(isAssuranceSlot(_event))ctx.waitUntil(
      actualWork.then(
        summary=>saveHourlyWorkflowOutcomes(env,new Date(_event.scheduledTime),summary),
        ()=>saveHourlyWorkflowOutcomes(env,new Date(_event.scheduledTime),
          {mail_status:"failed",stages:{}})
      ).then(info=>console.log("ewm_operational_hourly_outcomes",JSON.stringify(info)))
       .catch(error=>console.error("ewm_operational_hourly_outcomes_failed",safeInfrastructureFailure(error)))
    );
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    // Preview URLs are public by default. Never query a potentially Production
    // DB until the separate Preview runtime flag and D1 proof both pass.
    if (isIsolatedPreviewWorker(env) || isWorkerPreviewHost(url.hostname)) {
      if (!(await verifiedWorkerPreviewDatabase(env))) {
        return Response.json(
          { service: "energy-with-mark-follow-up", status: "preview_database_not_verified" },
          { status: 503, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } },
        );
      }
    }
    if (request.method === "GET" && (url.pathname === "/health/section2-schema" || url.pathname === "/health/section2")) {
      const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
      try {
        const schema = await section2SchemaStatus(env.DB);
        return Response.json(
          { service: "energy-with-mark-follow-up", status: schema.state,
            objects_present: schema.objects_present, objects_expected: schema.objects_expected,
            migrations_recorded: schema.migrations_recorded.length,
            migrations_expected: 3 },
          { status: schema.ready ? 200 : 503, headers }
        );
      } catch {
        return Response.json(
          { service: "energy-with-mark-follow-up", status: "unavailable" },
          { status: 503, headers }
        );
      }
    }
    if (request.method === "GET" && url.pathname === "/health/db") {
      const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
      const tables = ["enquiries", "people", "opportunities", "activity_events", "lark_mail_connection", "lark_mail_messages"];
      try {
        if (!env.DB || typeof env.DB.prepare !== "function") throw new Error("database_binding_missing");
        const result = await env.DB.prepare(
          "SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN (?, ?, ?, ?, ?, ?)"
        ).bind(...tables).first();
        if (Number(result?.count ?? 0) !== tables.length) {
          return Response.json(
            { service: "energy-with-mark-follow-up", status: "schema_not_ready", database: "reachable" },
            { status: 503, headers },
          );
        }
        return Response.json(
          { service: "energy-with-mark-follow-up", status: "ready", database: "reachable", schema: "ready" },
          { headers },
        );
      } catch {
        return Response.json(
          { service: "energy-with-mark-follow-up", status: "database_unavailable", database: "unavailable" },
          { status: 503, headers },
        );
      }
    }
    if (request.method === "GET" && url.pathname === "/health") {
      return healthResponse(env);
    }
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  },
};
