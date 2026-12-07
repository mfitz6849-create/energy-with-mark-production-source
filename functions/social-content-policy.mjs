import {inspectMetaCaption} from "./meta-caption-policy.mjs";
import {melbourneDateKey} from "./melbourne-time.mjs";
export const SOCIAL_DESTINATIONS = Object.freeze({
  facebook: Object.freeze({ account_id: "1205946702606091", account_label: "Energy With Mark Facebook" }),
  instagram: Object.freeze({ account_id: "mark.fitzpatrick2026", account_label: "Energy With Mark Instagram" }),
  tiktok: Object.freeze({ account_id: "markfitzpatrickenergy", account_label: "Energy With Mark TikTok" }),
  youtube: Object.freeze({ account_id: "UCEhh2kBVexuoOyZ6FM7cJgQ", account_label: "Energy With Mark YouTube" })
});
const PLATFORMS = new Set(Object.keys(SOCIAL_DESTINATIONS));
const ASSET_HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const CTA_HOSTS = new Set(["energywithmark.com.au"]);
const HEX = /^[a-f0-9]{64}$/i;

export const sha256 = async value => {
  const data = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
};

export async function verifyHostedAsset(url, expectedHash, expectedMediaType, fetcher = fetch) {
  const approvedUrl = safeAssetUrl(url);
  if (!approvedUrl || !HEX.test(String(expectedHash ?? ""))) throw new Error("The asset URL or digest is invalid.");
  const response = await fetcher(approvedUrl, { redirect: "error", headers: { "accept": "image/avif,image/webp,image/png,image/jpeg,video/mp4" } });
  if (!response.ok) throw new Error("Finished media could not be retrieved from the approved business host.");
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!new Set(["image/avif", "image/webp", "image/png", "image/jpeg", "video/mp4"]).has(type)) throw new Error("The finished asset must be a supported image or MP4 video.");
  if ((expectedMediaType === "image" && !type.startsWith("image/")) || (expectedMediaType === "video" && type !== "video/mp4")) throw new Error("The finished asset format does not match the selected image or video type.");
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > 50 * 1024 * 1024) throw new Error("The finished asset exceeds the 50 MB limit.");
  if (!response.body) throw new Error("The finished asset could not be read.");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 50 * 1024 * 1024) {
        await reader.cancel("asset exceeds the configured limit");
        throw new Error("The finished asset exceeds the 50 MB limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!total) throw new Error("The finished asset is empty.");
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const digest = await sha256(bytes);
  if (digest !== expectedHash.toLowerCase()) throw new Error("The asset digest does not match the file bytes. Upload the exact reviewed file again.");
  return { content_type: type, size_bytes: bytes.length, verified_sha256: digest };
}

function safeHttpsUrl(value, allowedHosts) {
  try {
    const url = new URL(String(value ?? ""));
    if (url.protocol !== "https:" || url.username || url.password || !allowedHosts.has(url.hostname.toLowerCase())) return null;
    return url.href;
  } catch { return null; }
}
function safeAssetUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    const host = url.hostname.toLowerCase();
    const allowed = ASSET_HOSTS.has(host) || host.endsWith(".energy-with-mark-business.pages.dev");
    if (url.protocol !== "https:" || url.username || url.password || !allowed || url.hash) return null;
    return url.href;
  } catch { return null; }
}
function safeResearchUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (url.protocol !== "https:" || url.username || url.password || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.startsWith("[") || /^[0-9.]+$/.test(host) || !host.includes(".")) return null;
    return url.href;
  } catch { return null; }
}

export function validateCreative(input) {
  if (!input || typeof input !== "object") return { ok: false, error: "A creative brief is required." };
  const concept = String(input.concept ?? "").trim();
  const audience = String(input.audience ?? "").trim();
  const objective = String(input.objective ?? "").trim();
  const cta = safeHttpsUrl(input.cta_url, CTA_HOSTS);
  const research = Array.isArray(input.research) ? input.research : [];
  const caveats = Array.isArray(input.caveats) ? input.caveats : [];
  if (concept.length < 5 || concept.length > 240 || audience.length < 2 || audience.length > 120 || objective.length < 5 || objective.length > 240 || !cta) return { ok: false, error: "The topic, audience, objective and canonical CTA need review." };
  const today = melbourneDateKey();
  if (!research.length || research.length > 12 || research.some(item => {
    if (!item || typeof item !== "object" || typeof item.claim !== "string" || item.claim.trim().length < 8 || !safeResearchUrl(item.url) || !/^\d{4}-\d{2}-\d{2}$/.test(item.checked_at ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(item.recheck_by ?? "")) return true;
    return item.checked_at > today || item.recheck_by <= today || item.recheck_by < item.checked_at;
  })) return { ok: false, error: "Add current, dated, checkable source evidence and a future recheck date before preparing the brief." };
  if (caveats.length > 12 || caveats.some(item => typeof item !== "string" || item.trim().length < 8)) return { ok: false, error: "Each material limitation must be stated clearly." };
  return { ok: true, value: { concept, audience, objective, cta_url: cta, research, caveats } };
}

export function validateVariant(input, now = new Date()) {
  if (!input || !PLATFORMS.has(input.platform)) return { ok: false, error: "Choose a supported platform." };
  const body = String(input.body ?? "").trim();
  const title = String(input.title ?? "").trim();
  const destination = SOCIAL_DESTINATIONS[input.platform];
  const account = destination?.account_label ?? "";
  const accountId = String(input.account_id ?? "").trim();
  if (!destination || accountId !== destination.account_id) return { ok: false, error: "Choose the exact currently connected Metricool account for this platform." };
  const cta = safeHttpsUrl(input.cta_url, CTA_HOSTS);
  const asset = safeAssetUrl(input.asset_url);
  const hash = String(input.asset_sha256 ?? "").toLowerCase();
  const rights = ["owner_created", "licensed", "original_generated"].includes(input.rights_basis);
  const at = Date.parse(input.publish_at);
  if (body.length < 20 || body.length > 5000 || title.length > 200 || account.length < 2 || account.length > 120 || accountId.length < 2 || accountId.length > 200 || !cta || !asset || !HEX.test(hash) || !rights || String(input.rights_evidence ?? "").trim().length < 8 || String(input.alt_text ?? "").trim().length < 8 || !Number.isFinite(at) || at <= now.getTime()) return { ok: false, error: "The finished platform version needs copy, an exact destination account, a future slot, verified media, alt text and documented rights." };
  const meta=inspectMetaCaption({platform:input.platform,title,body,
   first_comment:input.first_comment||"",pinned_comment:input.pinned_comment||"",
   comments:input.comments||null,publish_at:input.publish_at,
   facebook_link_campaign:input.facebook_link_campaign||null});
  if(!meta.ok)return {ok:false,error:"Public Meta caption policy: "+meta.reason};
  if (input.media_type === "carousel") return { ok: false, error: "Carousel items require a complete multi-asset workflow and are not supported yet." };
  if (input.platform === "instagram" && !["image", "video"].includes(input.media_type)) return { ok: false, error: "Instagram requires image or video media." };
  if (input.platform === "youtube" && (input.media_type !== "video" || typeof input.youtube_made_for_kids !== "boolean")) return { ok: false, error: "YouTube publication requires a finished video and an explicit made-for-kids audience setting." };
  if (input.platform === "tiktok" && !["image", "video"].includes(input.media_type)) return { ok: false, error: "TikTok requires a finished image or video asset." };
  return { ok: true, value: { ...input, title, body, meta_external_link:meta.has_external_link, facebook_link_campaign:meta.facebook_link_campaign, account_label: account, account_id: accountId, youtube_made_for_kids: input.platform === "youtube" ? input.youtube_made_for_kids : null, cta_url: cta, asset_url: asset, asset_sha256: hash, text_sha256: input.text_sha256, publish_at: new Date(at).toISOString() } };
}

export async function createImmutableManifest(items, batchId, createdAt = new Date().toISOString()) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 10) return { ok: false, error: "A review batch must contain between one and ten platform items." };
  const ids = new Set();
  for (const item of items) {
    if (!item?.item_id || ids.has(item.item_id) || !item?.creative_id || !Number.isInteger(item.revision) || !PLATFORMS.has(item.platform) || !String(item.account_id ?? "").trim() || !HEX.test(item.item_sha256 ?? "") || !HEX.test(item.asset_sha256 ?? "") || !HEX.test(item.text_sha256 ?? "")) return { ok: false, error: "Every batch item needs a unique ID, exact creative revision, platform, destination account, item digest, asset digest and text digest." };
    ids.add(item.item_id);
  }
  const manifestItems = await Promise.all(items.map(async item => ({ ...item, action_key: await sha256(`ewm-social-action-v1:${batchId}:${item.item_id}:${item.item_sha256}`) })));
  const manifest = { schema: "ewm-social-batch-v1", batch_id: batchId, created_at: createdAt, owner_approval_required: true, items: manifestItems };
  const canonical = JSON.stringify(manifest);
  return { ok: true, manifest, manifest_sha256: await sha256(canonical) };
}

export function validateProviderReport(input, approvedItem) {
  if (!input || !approvedItem || !["metricool", "buffer", "native"].includes(input.provider)) return { ok: false, error: "Provider report does not match an approved item." };
  if (input.item_id !== approvedItem.item_id || input.item_sha256 !== approvedItem.item_sha256 || !String(input.provider_post_id ?? "").trim() || !safeHttpsUrl(input.provider_url, new Set(["metricool.com", "app.metricool.com", "buffer.com", "publish.buffer.com", "facebook.com", "instagram.com", "linkedin.com", "youtube.com", "tiktok.com"]))) return { ok: false, error: "Provider evidence does not identify the exact approved item and provider record." };
  if (!new Set(["scheduled", "published", "removed", "failed"]).has(input.reported_state)) return { ok: false, error: "Provider state is not recognized." };
  return { ok: true, evidence_class: "owner_reported_unverified", operational_status: "reported_unverified" };
}


// A publishing work order must not be actionable after its time or its source
// review expires. This check never authorises posting or external provider use.
export function evaluateSocialWorkOrderFreshness(manifest,now=new Date()) {
 const reasons=[];
 const time=now instanceof Date?now.getTime():NaN;
 if(!Number.isFinite(time))return {ready:false,reasons:["Invalid review time."]};
 // The owner/business research dates use Melbourne calendar days, not UTC.
 // At 09:45 Melbourne on 11 Nov it is 10 Nov UTC: a checked-at date of
 // 2026-11-11 is valid, not future research. Date expiry still fails closed.
 // Keep publish_at as an absolute UTC instant.
 const dateParts=new Intl.DateTimeFormat("en-AU",{
  timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(now);
 const datePart=type=>dateParts.find(part=>part.type===type)?.value||"";
 const today=datePart("year")+"-"+datePart("month")+"-"+datePart("day");
 if(!manifest||!Array.isArray(manifest.items)||manifest.items.length<1||manifest.items.length>10)
  return {ready:false,reasons:["The approved manifest has no valid batch items."]};
 for(const item of manifest.items){
  const label=String(item?.platform||"item")+" "+String(item?.item_id||"unknown").slice(0,80);
  const publish=Date.parse(item?.publish_at);
  if(!Number.isFinite(publish)||publish<=time+10*60*1000)
   reasons.push(label+": publishing time has passed or is too close; prepare a new reviewed version.");
  if(!Array.isArray(item?.research)||item.research.length<1)
   reasons.push(label+": dated research evidence is missing.");
  else for(const source of item.research){
   if(!source||typeof source.checked_at!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(source.checked_at)||
      typeof source.recheck_by!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(source.recheck_by)||
      source.checked_at>today||source.recheck_by<=today||source.recheck_by<source.checked_at)
    {reasons.push(label+": the supporting claim must be checked again.");break;}
  }
 }
 return {ready:reasons.length===0,reasons};
}
