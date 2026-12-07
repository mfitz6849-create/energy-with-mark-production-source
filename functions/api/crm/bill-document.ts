import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { matchesBillDocumentType } from "../../bill-image-format.mjs";

type StoredDocument = { id: string; filename: string; mime_type: string; byte_size: number; file_bytes?: number[] };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isOwnerApplicationHost(new URL(request.url).hostname) || !(await requireOwner(request, env))) {
    return Response.json({ error: "Owner access required." }, { status: 401, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Choose a valid document." }, { status: 400 });
  try {
    const row = await env.DB.prepare("SELECT id, filename, mime_type, byte_size, file_bytes FROM bill_documents WHERE id = ? LIMIT 1")
      .bind(id).first<StoredDocument>();
    if (!row?.file_bytes) return Response.json({ error: "Document not found." }, { status: 404 });
    const bytes = new Uint8Array(row.file_bytes);
    if (bytes.byteLength !== row.byte_size || !matchesBillDocumentType(bytes, row.mime_type)) return Response.json({ error: "Stored document failed its integrity check." }, { status: 500 });
    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": row.mime_type,
        "content-length": String(bytes.byteLength),
        "content-disposition": `attachment; filename="${row.filename}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox",
        "referrer-policy": "no-referrer",
      },
    });
  } catch (error) {
    console.error("Bill document download failed", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "The document could not be retrieved." }, { status: 503, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
};
const BILL_REMOVAL_REASONS = new Set([
  "customer_request",
  "no_longer_needed",
  "duplicate_or_wrong_file",
  "test_data_cleanup",
  "other_owner_approved_reason",
]);

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!isOwnerApplicationHost(url.hostname) || !(await requireOwner(request, env))) {
    return Response.json({ error: "Owner access required." }, { status: 401, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  if (request.headers.get("origin") !== url.origin) {
    return Response.json({ error: "Same-origin removal required." }, { status: 403, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  const id = url.searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Choose a valid document." }, { status: 400, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 1024) return Response.json({ error: "Removal request is too long." }, { status: 413, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    let body: { reason?: unknown };
    try { body = JSON.parse(raw) as { reason?: unknown }; } catch { return Response.json({ error: "Invalid removal request." }, { status: 400, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } }); }
    if (typeof body.reason !== "string" || !BILL_REMOVAL_REASONS.has(body.reason)) {
      return Response.json({ error: "Choose a valid removal reason." }, { status: 400, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    }
    const document = await env.DB.prepare(`
      SELECT d.id, d.enquiry_id, d.byte_size, e.opportunity_id
      FROM bill_documents d JOIN enquiries e ON e.id = d.enquiry_id
      WHERE d.id = ? LIMIT 1
    `).bind(id).first<{ id: string; enquiry_id: string; byte_size: number; opportunity_id: string }>();
    if (!document) return Response.json({ error: "Document not found." }, { status: 404, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    const occurredAt = new Date().toISOString();
    const statements: D1PreparedStatement[] = [
      env.DB.prepare(`
        INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at)
        SELECT ?, ?, ?, 'owner_bill_document_removed', 'Owner removed a stored bill document after review', ?, ?
        WHERE EXISTS (SELECT 1 FROM bill_documents WHERE id = ?)
      `).bind(crypto.randomUUID(), document.enquiry_id, document.opportunity_id, JSON.stringify({ source: "owner_crm_retention_review", reason: body.reason, removed_byte_size: document.byte_size }), occurredAt, id),
      env.DB.prepare("DELETE FROM bill_documents WHERE id = ?").bind(id),
    ];
    const [audit, removed] = await env.DB.batch(statements);
    const removedCount = Number(removed?.meta?.changes || 0);
    if (removedCount !== 1) return Response.json({ error: "Document not found or it was already removed." }, { status: 404, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    if (Number(audit?.meta?.changes || 0) !== 1) throw new Error("Bill document removal audit entry was not recorded.");
    return Response.json({ ok: true, removed: true, bytes_freed: Number(document.byte_size), audit_recorded: true }, { status: 200, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  } catch (error) {
    console.error("Bill document removal failed", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "The document could not be removed from active CRM storage." }, { status: 503, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
};
