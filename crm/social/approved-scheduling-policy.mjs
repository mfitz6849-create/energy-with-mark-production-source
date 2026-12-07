// Pure, read-only guard for an exact owner-approved and reverified social work order.
export const APPROVED_SOCIAL_BATCH_STATES=new Set(["approved_pending_handoff","handoff_pending","reported_unverified"]);
export function approvedMetricoolHandoff(order){
 if(!order||!APPROVED_SOCIAL_BATCH_STATES.has(order.status)||order.execution_readiness!=="reviewed_current_media"||
   typeof order.manifest_sha256!=="string"||order.manifest_sha256.length!==64||
   !order.work_order||!Array.isArray(order.work_order.items)||
   order.work_order.items.length===0||order.work_order.items.length>10||
   order.work_order.items.some(item=>!item?.action_key||!item?.asset_url||!item?.account_id||
     !item?.platform||!item?.publish_at))throw Error("This batch is not currently cleared for scheduling. Review it again.");
 return "ENERGY WITH MARK — OWNER-APPROVED SOCIAL SCHEDULING HANDOFF\n"+
 "This is a COPY of an exact owner-approved CRM work order, NOT a schedule confirmation.\n\n"+
 "Please use my connected Metricool app where available to schedule ONLY the listed approved posts.\n"+
 "Before each provider action: confirm the actual destination account, live asset URL, supported format, current facts and future Melbourne time. "+
 "Use the unchanged approved copy, media, CTA and platform; never invent or substitute a file. "+
 "Prevent duplicate scheduling using each item's action_key and a current provider-queue check. "+
 "If unavailable, expired, changed, outside approved destinations, or already scheduled, HOLD that item and explain why. "+
 "For each successfully scheduled post obtain actual Metricool provider post ID, confirmed provider state and URL where available; report failed or uncertain outcomes separately. "+
 "A scheduled post is not proof of publication. Do not add platforms, rewrite creative or publish without approval.\n\n"+
 "Owner-approved work order (provider execution NOT confirmed):\n"+
 JSON.stringify({schema:"ewm-approved-social-scheduling-handoff-v1",batch_id:order.work_order.batch_id,
 manifest_sha256:order.manifest_sha256,media_reverified_at:order.media_reverified_at,
 items:order.work_order.items},null,2);
}
