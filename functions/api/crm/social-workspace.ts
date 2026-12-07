import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
import { requireOwner, isOwnerApplicationHost, type Env } from "../../_auth";
import { createImmutableManifest, sha256, SOCIAL_DESTINATIONS, validateCreative, validateProviderReport, validateVariant, evaluateSocialWorkOrderFreshness } from "../../social-content-policy.mjs";
import {verifySocialPostMedia} from "../../studio-social-media-bridge.mjs";
import {validateCompleteImagePostPackage} from "../../studio-complete-image-post.mjs";
import {screenRecentStudioCandidates} from "../../studio-candidate-version-policy.mjs";
import {validateStudioLibraryItem} from "../../studio-library-intake.mjs";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
const fail = (message: string, status: number) => json({ error: message }, status);
const id = () => crypto.randomUUID();
const safeJson = (value: unknown) => JSON.stringify(value ?? []);
const authorized = async (request: Request, env: Env) => isOwnerApplicationHost(new URL(request.url).hostname) && requireOwner(request, env);
type SocialEnv = Env & { DB: D1Database; EWM_MEDIA?:R2Bucket };
async function verifyManifestForOwnerReview(env:SocialEnv, manifestText: string, expectedDigest: string): Promise<{ ok: true; manifest: any } | { ok: false }> {
  if (await sha256(manifestText) !== expectedDigest) return { ok: false };
  let manifest: any;
  try { manifest = JSON.parse(manifestText); } catch { return { ok: false }; }
  if (manifest?.schema !== "ewm-social-batch-v1" || !Array.isArray(manifest.items) || manifest.items.length < 1 || manifest.items.length > 10) return { ok: false };
  const verifiedMedia = new Set<string>();
  for (const item of manifest.items) {
    if (!item || typeof item !== "object" || typeof item.asset_url !== "string" || typeof item.asset_sha256 !== "string" || !["image", "video"].includes(item.media_type)) return { ok: false };
    const { item_sha256, action_key, ...snapshot } = item;
    if (typeof item_sha256 !== "string" || await sha256(JSON.stringify(snapshot)) !== item_sha256) return { ok: false };
    if (action_key !== await sha256(`ewm-social-action-v1:${manifest.batch_id}:${item.item_id}:${item_sha256}`)) return { ok: false };
    const textDigest = await sha256(JSON.stringify({ platform: item.platform, title: item.title, body: item.body, hashtags: item.hashtags ?? [], cta_url: item.cta_url }));
    if (textDigest !== item.text_sha256) return { ok: false };
    // Facebook and Instagram can share the exact image: check the private
    // SHA-backed file once per unique media asset, not once per caption.
    const mediaKey = item.media_type + ":" + item.asset_sha256 + ":" + item.asset_url;
    if (!verifiedMedia.has(mediaKey)) {
      try { await verifySocialPostMedia(env,item.asset_url,item.asset_sha256,item.media_type); }
      catch { return { ok: false }; }
      verifiedMedia.add(mediaKey);
    }
  }
  return { ok: true, manifest };
}
async function readJsonBounded(request: Request, limit: number): Promise<{ ok: true; value: Record<string, any> } | { ok: false; status: number; error: string }> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > limit) return { ok: false, status: 413, error: "The request is too large." };
  if (!request.body) return { ok: false, status: 400, error: "A JSON request body is required." };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel("request exceeds the configured limit");
        return { ok: false, status: 413, error: "The request is too large." };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "The JSON request could not be read." };
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, status: 400, error: "A JSON object is required." };
    return { ok: true, value };
  } catch {
    return { ok: false, status: 400, error: "The JSON request is invalid." };
  }
}

export const onRequestGet: PagesFunction<SocialEnv> = async ({ request, env }) => {
  if (!(await authorized(request, env))) return fail("Owner access required.", 401);
  try {
    const workOrderId = new URL(request.url).searchParams.get("work_order");
    const batchReviewId = new URL(request.url).searchParams.get("batch_review");
    // Lightweight, read-only, source-of-truth queue for Today AND guided work.
    // A saved row does not grant approval; the exact batch_review endpoint
    // verifies its immutable manifest, private file and current dates.
    if (new URL(request.url).searchParams.get("pending_review") === "1") {
      const rows = await env.DB.prepare("SELECT id,status,manifest_sha256,created_at FROM social_batches WHERE status='pending_owner_approval' ORDER BY created_at DESC LIMIT 12").all();
      return json({batches:rows.results || [],observed_at:new Date().toISOString(),limit:12});
    }
    if (batchReviewId) {
      const batch = await env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256 FROM social_batches WHERE id=? AND status='pending_owner_approval'").bind(batchReviewId).first<{ id: string; status: string; manifest_json: string; manifest_sha256: string }>();
      if (!batch) return fail("No pending batch is available for owner review.", 404);
      const verified = await verifyManifestForOwnerReview(env,batch.manifest_json, batch.manifest_sha256);
      if (!verified.ok) return fail("The pending batch or its exact media could not be verified. Prepare a new batch.", 409);
      const freshness = evaluateSocialWorkOrderFreshness(verified.manifest);
      return json({ batch_review: verified.manifest, manifest_sha256: batch.manifest_sha256, status: batch.status, approval_readiness: freshness.ready ? "current" : "held_for_recheck", approval_hold_reasons: freshness.reasons });
    }
    if (workOrderId) {
      const batch = await env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256,approved_at FROM social_batches WHERE id=? AND status IN ('approved_pending_handoff','handoff_pending','reported_unverified')").bind(workOrderId).first<{ id: string; status: string; manifest_json: string; manifest_sha256: string; approved_at: string | null }>();
      if (!batch) return fail("No approved publishing work order was found.", 404);
      if (await sha256(batch.manifest_json) !== batch.manifest_sha256) return fail("The approved work order integrity check failed.", 409);
      // A valid historic approval is not an indefinitely executable order.
      // Read-only access can show the original immutable manifest, but the
      // operator controls must hold if a schedule or source has expired.
      const manifest = JSON.parse(batch.manifest_json);
      const freshness = evaluateSocialWorkOrderFreshness(manifest);
      if (freshness.ready) {
        const checked = await verifyManifestForOwnerReview(env,batch.manifest_json, batch.manifest_sha256);
        if (!checked.ok) return fail("The approved media has changed or is unavailable. Do not schedule this work order.", 409);
      }
      return json({ work_order: manifest, manifest_sha256: batch.manifest_sha256, approved_at: batch.approved_at, status: batch.status, send_authorized: false, execution_readiness: freshness.ready ? "reviewed_current_media" : "held_expired_or_stale", execution_hold_reasons: freshness.reasons, media_reverified_at: freshness.ready ? new Date().toISOString() : null, execution_rules: { edit_approved_content: false, idempotency_field: "action_key", verify_each_provider_result_independently: true, publication_requires_separate_public_readback: true } });
    }
    const [creatives, variants, batches] = await Promise.all([
      env.DB.prepare("SELECT id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_at FROM social_creatives ORDER BY created_at DESC, id ASC LIMIT 250").all(),
      env.DB.prepare("SELECT v.*,c.concept,c.audience,c.objective, CASE WHEN EXISTS (SELECT 1 FROM social_batch_items prior WHERE prior.creative_id=v.creative_id AND prior.revision=v.revision AND prior.platform=v.platform) THEN 1 ELSE 0 END AS already_batched FROM social_variants v JOIN social_creatives c ON c.id=v.creative_id AND c.revision=v.revision ORDER BY v.publish_at ASC LIMIT 200").all(),
      env.DB.prepare("SELECT b.id,b.status,b.manifest_sha256,b.approved_at,b.created_at,(SELECT COUNT(*) FROM social_batch_items i WHERE i.batch_id=b.id) AS item_count,(SELECT COUNT(*) FROM social_provider_receipts r WHERE r.batch_id=b.id) AS reported_receipt_count FROM social_batches b ORDER BY b.created_at DESC LIMIT 50").all()
    ]);
    return json({ observed_at: new Date().toISOString(), creatives: creatives.results, variants: variants.results, batches: batches.results, capability: { provider: "Metricool MCP", provider_connection: "Provider connection not independently verified. Approved work orders require an available external or manual scheduling route and provider readback.", provider_brand_id: "7085066", provider_timezone: "Australia/Melbourne", destinations: SOCIAL_DESTINATIONS, destinations_checked_at: "2026-10-26", automatic_publishing: false, external_send: false } });
  } catch (error) {
    console.error("Social workspace read failed", error instanceof Error ? error.name : "database_error");
    return fail("Social content workspace is unavailable. Check the Production database schema and permissions; no publishing action was taken.", 503);
  }
};

export const onRequestPost: PagesFunction<SocialEnv> = async ({ request, env }) => {
  const owner = await authorized(request, env);
  if (!owner) return fail("Owner access required.", 401);
  if (request.headers.get("origin") !== new URL(request.url).origin) return fail("The update must come from the owner workspace.", 403);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return fail("A JSON request is required.", 415);
  try {
    const parsed = await readJsonBounded(request, 24000);
    if (!parsed.ok) return fail(parsed.error, parsed.status);
    const input = parsed.value;
    if (input.action === "prepare_complete_image_post") {
      // One complete, externally prepared original image + sourced copy package.
      // This prepares exactly one immutable review batch, NEVER approval/sending.
      if (!env.EWM_MEDIA) return fail("Private artwork storage is unavailable. No post was prepared.",503);
      const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
      if(!policy)return fail("Protected Studio evidence unavailable. No post was prepared.",503);
      const {RECENT_HELD_STUDIO_CANDIDATES}=policy;
      const submission = input.post_package;
      const artwork = submission?.artwork || {};
      const candidate = screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
        .find((c:any)=>c.kind==="static_artwork"&&
          c.eligible_for_owner_intake===true&&validateStudioLibraryItem(c).ok&&
          c.source_id===artwork.source_id&&
          c.source_sha256===String(artwork.sha256||"").toLowerCase());
      if (!candidate) return fail("The original artwork is not a current verified Studio source.",409);
      // The same original SHA may not be attributed to two conflicting
      // source records. Never guess which Library/creator rights record applies.
      const collisions=screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
        .filter((c:any)=>c.kind==="static_artwork"&&c.eligible_for_owner_intake===true&&
          c.source_sha256===candidate.source_sha256);
      if (collisions.length!==1) return fail("This image has conflicting source identities. Review evidence first.",409);
      const format=/\.(?:jpe?g)$/i.test(candidate.asset_member||candidate.library_path)?"jpg":"png";
      const object=await env.EWM_MEDIA.head("studio/artwork/"+candidate.source_sha256+"."+format);
      const hosted=Boolean(object&&object.size>=24&&object.size<=8*1024*1024&&
        object.customMetadata?.sha256===candidate.source_sha256&&
        object.customMetadata?.source_id===candidate.source_id&&
        object.customMetadata?.source_kind==="verified_studio_artwork"&&
        object.customMetadata?.state==="held"&&
        object.httpMetadata?.contentType===(format==="png"?"image/png":"image/jpeg"));
      const source={source_id:candidate.source_id,sha256:candidate.source_sha256,
        format,hosted,ambiguous_hash:false};
      const checked=validateCompleteImagePostPackage(submission,source);
      if (!checked.ok) return fail(checked.error,409);
      let mediaProof:any;
      try { mediaProof=await verifySocialPostMedia(env,checked.canonical_url,source.sha256,"image"); }
      catch (error) {return fail(error instanceof Error?error.message:"Finished image bytes could not be verified.",409);}
      const identity=await sha256(JSON.stringify({schema:submission.schema,
        creative:checked.creative,artwork:checked.artwork,variants:checked.variants}));
      const identityUUID=(suffix:string)=>{
        const raw=identity.slice(0,32);
        const bytes=raw.slice(0,24)+suffix.padStart(8,"0");
        return bytes.slice(0,8)+"-"+bytes.slice(8,12)+"-4"+bytes.slice(13,16)+
          "-a"+bytes.slice(17,20)+"-"+bytes.slice(20,32);
      };
      const creativeId=identityUUID("1"),batchId=identityUUID("2");
      const existing=await env.DB.prepare("SELECT id,status FROM social_batches WHERE id=?")
        .bind(batchId).first<{id:string;status:string}>();
      if (existing)return fail("This exact finished post has already been prepared. Open Review Posts instead of importing it again.",409);
      const versions:any[]=[];
      for (const value of checked.variants) {
        const variantId=identityUUID(String(versions.length+3));
        const textHash=await sha256(JSON.stringify({
          platform:value.platform,title:value.title,body:value.body,
          hashtags:value.hashtags??[],cta_url:value.cta_url
        }));
        const quality={current_source_evidence_attached:true,
          source_claim_accuracy:"owner_review_required",caveat_review:"owner_review_required",
          cta_uses_approved_host:true,rights_evidence_recorded:true,
          asset_bytes_verified:true,asset_content_type:mediaProof.content_type,
          asset_size_bytes:mediaProof.size_bytes,asset_sha256:mediaProof.verified_sha256,
          platform_format_review:"owner_review_required",human_final_review_required:true,
          studio_source_id:checked.artwork.source_id,brand_review:checked.artwork.brand_review};
        const snapshot={item_id:variantId,creative_id:creativeId,revision:1,
          platform:value.platform,account_label:value.account_label,
          account_id:value.account_id,youtube_made_for_kids:null,
          concept:checked.creative.concept,audience:checked.creative.audience,
          objective:checked.creative.objective,title:value.title,body:value.body,
          hashtags:value.hashtags??[],cta_url:value.cta_url,media_type:"image",
          asset_url:value.asset_url,asset_sha256:value.asset_sha256,
          rights_basis:value.rights_basis,rights_evidence:value.rights_evidence,
          alt_text:value.alt_text,publish_at:value.publish_at,text_sha256:textHash,
          research:checked.creative.research,caveats:checked.creative.caveats,
          meta_external_link:value.meta_external_link===true,
          facebook_link_campaign:value.facebook_link_campaign||null};
        const itemHash=await sha256(JSON.stringify(snapshot));
        versions.push({id:variantId,value,textHash,quality,snapshot,itemHash});
      }
      const batchItems=versions.map(v=>({...v.snapshot,item_sha256:v.itemHash}));
      const result=await createImmutableManifest(batchItems,batchId);
      if (!result.ok) return fail(result.error,400);
      const freshness=evaluateSocialWorkOrderFreshness(result.manifest);
      if (!freshness.ready)return fail("The source check or publishing date is out of date: "+freshness.reasons.join(" "),409);
      const manifestText=JSON.stringify(result.manifest);
      const mediaVerified=await verifyManifestForOwnerReview(env,manifestText,result.manifest_sha256);
      if (!mediaVerified.ok)return fail("The saved original image failed exact review verification. Nothing was prepared.",409);
      // D1.batch is transactional. No partial brief/variant records or owner
      // approval are created if any validation or database write fails.
      const writes=[
        env.DB.prepare("INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_by) VALUES (?,1,?,?,?,?,?,?, 'ready',?)")
          .bind(creativeId,checked.creative.concept,checked.creative.audience,
            checked.creative.objective,checked.creative.cta_url,
            safeJson(checked.creative.research),safeJson(checked.creative.caveats),owner.email)
      ];
      for (const v of versions) {
        const value=v.value;
        writes.push(env.DB.prepare("INSERT INTO social_variants (id,creative_id,revision,platform,account_label,account_id,youtube_made_for_kids,title,body,hashtags_json,cta_url,media_type,asset_url,asset_sha256,rights_basis,rights_evidence,alt_text,publish_at,text_sha256,quality_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(v.id,creativeId,1,value.platform,value.account_label,value.account_id,null,
            value.title,value.body,safeJson(value.hashtags??[]),value.cta_url,"image",
            value.asset_url,value.asset_sha256,value.rights_basis,value.rights_evidence,
            value.alt_text,value.publish_at,v.textHash,JSON.stringify(v.quality)));
      }
      writes.push(env.DB.prepare("INSERT INTO social_batches (id,status,manifest_json,manifest_sha256,created_by) VALUES (?,'pending_owner_approval',?,?,?)")
        .bind(batchId,manifestText,result.manifest_sha256,owner.email));
      for (const item of batchItems) {
        writes.push(env.DB.prepare("INSERT INTO social_batch_items (batch_id,item_id,creative_id,revision,platform,item_json,item_sha256) VALUES (?,?,?,?,?,?,?)")
          .bind(batchId,item.item_id,item.creative_id,item.revision,item.platform,
            JSON.stringify(item),item.item_sha256));
      }
      await env.DB.batch(writes);
      return json({ok:true,status:"pending_owner_approval",batch_id:batchId,
        manifest_sha256:result.manifest_sha256,platforms:versions.map(v=>v.value.platform),
        original_artwork_sha256:source.sha256,owner_approval_required:true,
        publishing_authorized:false,provider_execution:"not_started"},201);
    }
    if (input.action === "create_brief") {
      const checked = validateCreative(input.creative);
      if (!checked.ok) return fail(checked.error, 400);
      const creativeId = id();
      await env.DB.prepare("INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_by) VALUES (?,1,?,?,?,?,?,?, 'brief',?)")
        .bind(creativeId, checked.value.concept, checked.value.audience, checked.value.objective, checked.value.cta_url, safeJson(checked.value.research), safeJson(checked.value.caveats), owner.email).run();
      return json({ ok: true, creative_id: creativeId, revision: 1, status: "brief", chatgpt_handoff: "manual_review_required" }, 201);
    }
    if (input.action === "revise_brief") {
      const creativeId = String(input.creative_id ?? "");
      const current = await env.DB.prepare("SELECT MAX(revision) AS revision FROM social_creatives WHERE id=?").bind(creativeId).first<{ revision: number | null }>();
      if (!current?.revision) return fail("The creative brief to revise was not found.", 404);
      const checked = validateCreative(input.creative);
      if (!checked.ok) return fail(checked.error, 400);
      const revision = Number(current.revision) + 1;
      await env.DB.prepare("INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_by) VALUES (?,?,?,?,?,?,?,?, 'brief',?)")
        .bind(creativeId, revision, checked.value.concept, checked.value.audience, checked.value.objective, checked.value.cta_url, safeJson(checked.value.research), safeJson(checked.value.caveats), owner.email).run();
      return json({ ok: true, creative_id: creativeId, revision, status: "brief", prior_revision_unchanged: true }, 201);
    }
    if (input.action === "save_variant") {
      const creativeId = String(input.creative_id ?? "");
      const revision = Number(input.revision);
      const parent = await env.DB.prepare("SELECT id,revision,status,cta_url FROM social_creatives WHERE id=? AND revision=?").bind(creativeId, revision).first<{ id: string; revision: number; status: string; cta_url: string }>();
      if (!parent || !["brief", "draft", "ready"].includes(parent.status)) return fail("The brief is unavailable or held.", 404);
      const checked = validateVariant(input.variant);
      if (!checked.ok) return fail(checked.error, 400);
      if (checked.value.cta_url !== parent.cta_url) return fail("The platform version must use the verified brief CTA.", 400);
      const value = checked.value;
      let assetProof: { content_type: string; size_bytes: number; verified_sha256: string };
      try { assetProof = await verifySocialPostMedia(env,value.asset_url,value.asset_sha256,value.media_type); }
      catch (error) { return fail(error instanceof Error ? error.message : "The finished asset could not be verified.", 400); }
      const textHash = await sha256(JSON.stringify({ platform: value.platform, title: value.title, body: value.body, hashtags: value.hashtags ?? [], cta_url: value.cta_url }));
      const variantId = id();
      const quality = { current_source_evidence_attached: true, source_claim_accuracy: "owner_review_required", caveat_review: "owner_review_required", cta_uses_approved_host: true, rights_evidence_recorded: true, asset_bytes_verified: true, asset_content_type: assetProof.content_type, asset_size_bytes: assetProof.size_bytes, asset_sha256: assetProof.verified_sha256, platform_format_review: "owner_review_required", human_final_review_required: true };
      await env.DB.batch([
        env.DB.prepare("INSERT INTO social_variants (id,creative_id,revision,platform,account_label,account_id,youtube_made_for_kids,title,body,hashtags_json,cta_url,media_type,asset_url,asset_sha256,rights_basis,rights_evidence,alt_text,publish_at,text_sha256,quality_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(variantId, creativeId, revision, value.platform, value.account_label, value.account_id, value.youtube_made_for_kids === null ? null : Number(value.youtube_made_for_kids), value.title, value.body, safeJson(value.hashtags), value.cta_url, value.media_type, value.asset_url, value.asset_sha256, value.rights_basis, value.rights_evidence, value.alt_text, value.publish_at, textHash, JSON.stringify(quality)),
        env.DB.prepare("UPDATE social_creatives SET status='ready' WHERE id=? AND revision=?").bind(creativeId, revision)
      ]);
      return json({ ok: true, variant_id: variantId, text_sha256: textHash, quality, status: "ready_for_owner_review" }, 201);
    }
    if (input.action === "prepare_batch") {
      const variantIds = Array.isArray(input.variant_ids) ? input.variant_ids.map(String) : [];
      if (variantIds.length < 1 || variantIds.length > 10 || new Set(variantIds).size !== variantIds.length) return fail("Choose between one and ten distinct finished platform items.", 400);
      const placeholders = variantIds.map(() => "?").join(",");
      const query = `SELECT v.*,c.concept,c.audience,c.objective,c.research_json,c.caveats_json FROM social_variants v JOIN social_creatives c ON c.id=v.creative_id AND c.revision=v.revision LEFT JOIN social_batch_items prior ON prior.creative_id=v.creative_id AND prior.revision=v.revision AND prior.platform=v.platform WHERE v.id IN (${placeholders}) AND prior.item_id IS NULL`;
      const rows = (await env.DB.prepare(query).bind(...variantIds).all()).results ?? [];
      if (rows.length !== variantIds.length) return fail("Every selected platform item must be a complete saved version.", 400);
      const batchId = id();
      const items = await Promise.all(rows.map(async (row: any) => {
        const snapshot = { item_id: row.id, creative_id: row.creative_id, revision: row.revision, platform: row.platform, account_label: row.account_label, account_id: row.account_id, youtube_made_for_kids: row.youtube_made_for_kids === null ? null : Boolean(row.youtube_made_for_kids), concept: row.concept, audience: row.audience, objective: row.objective, title: row.title, body: row.body, hashtags: JSON.parse(row.hashtags_json), cta_url: row.cta_url, media_type: row.media_type, asset_url: row.asset_url, asset_sha256: row.asset_sha256, rights_basis: row.rights_basis, rights_evidence: row.rights_evidence, alt_text: row.alt_text, publish_at: row.publish_at, text_sha256: row.text_sha256, research: JSON.parse(row.research_json), caveats: JSON.parse(row.caveats_json) };
        const itemHash = await sha256(JSON.stringify(snapshot));
        return { ...snapshot, item_sha256: itemHash };
      }));
      const result = await createImmutableManifest(items, batchId);
      if (!result.ok) return fail(result.error, 400);
      const freshness = evaluateSocialWorkOrderFreshness(result.manifest);
      if (!freshness.ready) return fail("A selected post is already too near publication or its source review is stale: " + freshness.reasons.join(" "), 409);
      const manifestText = JSON.stringify(result.manifest);
      // Do not create a permanent pending record for a missing or changed
      // artwork file. A saved source reference is not hosted and verified media.
      // Otherwise the UNIQUE creative/version/platform rule could strand the
      // owner with an unapprovable batch and needless manual rework.
      const mediaVerified = await verifyManifestForOwnerReview(env,manifestText, result.manifest_sha256);
      if (!mediaVerified.ok) return fail("The finished artwork or source evidence is not available and verified. This post remains unprepared; correct the source or image before reviewing.", 409);
      const writes = [env.DB.prepare("INSERT INTO social_batches (id,status,manifest_json,manifest_sha256,created_by) VALUES (?,'pending_owner_approval',?,?,?)").bind(batchId, manifestText, result.manifest_sha256, owner.email)];
      for (const item of items) writes.push(env.DB.prepare("INSERT INTO social_batch_items (batch_id,item_id,creative_id,revision,platform,item_json,item_sha256) VALUES (?,?,?,?,?,?,?)").bind(batchId, item.item_id, item.creative_id, item.revision, item.platform, JSON.stringify(item), item.item_sha256));
      await env.DB.batch(writes);
      return json({ ok: true, batch_id: batchId, item_count: items.length, manifest_sha256: result.manifest_sha256, status: "pending_owner_approval", publishing_authorized: false }, 201);
    }
    if (input.action === "approve_batch") {
      const batchId = String(input.batch_id ?? "");
      const batch = await env.DB.prepare("SELECT status,manifest_json,manifest_sha256 FROM social_batches WHERE id=?").bind(batchId).first<{ status: string; manifest_json: string; manifest_sha256: string }>();
      if (!batch || batch.status !== "pending_owner_approval") return fail("Only a pending batch can be approved.", 409);
      if (await sha256(batch.manifest_json) !== batch.manifest_sha256 || String(input.manifest_sha256 ?? "") !== batch.manifest_sha256) return fail("Review the currently displayed exact batch before approving it.", 409);
      const verified = await verifyManifestForOwnerReview(env,batch.manifest_json, batch.manifest_sha256);
      if (!verified.ok) return fail("The finished batch or its exact media changed after review. Prepare a new batch.", 409);
      const freshness = evaluateSocialWorkOrderFreshness(verified.manifest);
      if (!freshness.ready) return fail("The publishing date or research has expired. Prepare an updated exact version: " + freshness.reasons.join(" "), 409);
      const result = await env.DB.prepare("UPDATE social_batches SET status='approved_pending_handoff',approved_by=?,approved_at=datetime('now') WHERE id=? AND status='pending_owner_approval' AND manifest_sha256=?")
        .bind(owner.email, batchId, batch.manifest_sha256).run();
      if (!result.success || result.meta?.changes !== 1) return fail("Batch approval could not be saved. Refresh and review the current version.", 409);
      return json({ ok: true, batch_id: batchId, manifest_sha256: batch.manifest_sha256, status: "approved_pending_handoff", publishing_authorized: true, provider_execution: "not_started" });
    }
    if (input.action === "request_batch_changes") {
      const batchId = String(input.batch_id ?? "");
      const manifestHash = String(input.manifest_sha256 ?? "");
      const feedback = String(input.feedback ?? "").trim();
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(batchId) ||
          !/^[a-f0-9]{64}$/.test(manifestHash) || feedback.length < 10 || feedback.length > 800 ||
          /[\u0000-\u001f\u007f]/.test(feedback)) return fail("Describe the changes needed in 10–800 characters.",400);
      const batch = await env.DB.prepare("SELECT status,manifest_sha256 FROM social_batches WHERE id=? LIMIT 1")
        .bind(batchId).first<{status:string;manifest_sha256:string}>();
      if (!batch || batch.status !== "pending_owner_approval" || batch.manifest_sha256 !== manifestHash)
        return fail("This exact post is no longer waiting for a decision. Refresh Today.",409);
      if (!env.EWM_MEDIA) return fail("Private decision storage is temporarily unavailable. Nothing has changed.",503);
      const record={schema:"ewm-social-owner-change-request-v1",batch_id:batchId,
        manifest_sha256:manifestHash,feedback,requested_by:owner.email,requested_at:new Date().toISOString()};
      const recordText=JSON.stringify(record);
      const key="social/owner-change-requests/v1/"+batchId+".json";
      await env.EWM_MEDIA.put(key,recordText,{httpMetadata:{contentType:"application/json"},
        customMetadata:{batch_id:batchId,manifest_sha256:manifestHash,record_sha256:await sha256(recordText)}});
      const updated=await env.DB.prepare("UPDATE social_batches SET status='held' WHERE id=? AND status='pending_owner_approval' AND manifest_sha256=?")
        .bind(batchId,manifestHash).run();
      if (!updated.success || updated.meta?.changes !== 1) {
        await env.EWM_MEDIA.delete(key).catch(()=>{});
        return fail("The post changed while the correction request was being recorded. Refresh Today.",409);
      }
      return json({ok:true,batch_id:batchId,status:"held",review_outcome:"changes_requested",
        source_feedback_saved_privately:true,publishing_authorized:false});
    }
    if (input.action === "record_provider_report") {
      const batchId = String(input.batch_id ?? "");
      const itemId = String(input.item_id ?? "");
      const batch = await env.DB.prepare("SELECT status FROM social_batches WHERE id=?").bind(batchId).first<{ status: string }>();
      if (!batch || !["approved_pending_handoff", "handoff_pending", "reported_unverified"].includes(batch.status)) return fail("Provider reporting requires an approved batch.", 409);
      const item = await env.DB.prepare("SELECT item_json,item_sha256 FROM social_batch_items WHERE batch_id=? AND item_id=?").bind(batchId, itemId).first<{ item_json: string; item_sha256: string }>();
      if (!item) return fail("The item is not part of this approved batch.", 404);
      const checked = validateProviderReport({ ...input.report, item_id: itemId, item_sha256: input.report?.item_sha256 }, { ...JSON.parse(item.item_json), item_sha256: item.item_sha256 });
      if (!checked.ok) return fail(checked.error, 400);
      const report = input.report;
      const evidence = { provider: report.provider, provider_post_id: String(report.provider_post_id), provider_url: report.provider_url, reported_state: report.reported_state, observed_at: String(report.observed_at ?? "") };
      if (!/^\d{4}-\d{2}-\d{2}T/.test(evidence.observed_at)) return fail("Include the time the provider record was observed.", 400);
      const evidenceJson = JSON.stringify(evidence);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO social_provider_receipts (id,batch_id,item_id,provider,provider_post_id,provider_url,reported_state,reported_at,evidence_json,evidence_sha256,evidence_class) VALUES (?,?,?,?,?,?,?,?,?,?,'owner_reported_unverified')")
          .bind(id(), batchId, itemId, report.provider, evidence.provider_post_id, evidence.provider_url, report.reported_state, evidence.observed_at, evidenceJson, await sha256(evidenceJson)),
        env.DB.prepare("UPDATE social_batches SET status='reported_unverified' WHERE id=?").bind(batchId)
      ]);
      return json({ ok: true, evidence_class: checked.evidence_class, status: checked.operational_status, verified: false });
    }
    return fail("The requested social-content action is not supported.", 400);
  } catch (error) {
    console.error("Social workspace update failed", error instanceof Error ? error.name : "database_error");
    return fail("The social-content update could not be saved. Refresh and review the current batch.", 503);
  }
};

