import type { Env } from "../_auth";
import { detectBillDocumentType } from "../bill-image-format.mjs";

const MAX_FILE_BYTES = 1_800_000;
const MAX_FILES_PER_REQUEST = 5;
const MAX_FILES_PER_ENQUIRY = 20;
const MAX_REQUEST_BYTES = 10_000_000;

const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

function cleanFilename(value: string): string {
  const base = value.split(/[\\/]/).pop() ?? "bill-document";
  return base.normalize("NFKC").replace(/[^A-Za-z0-9._ -]/g, "_").replace(/\s+/g, " ").trim().slice(0, 100) || "bill-document";
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

async function readBoundedBody(request: Request, limit: number): Promise<ArrayBuffer | null> {
  const reader = request.body?.getReader();
  if (!reader) return new ArrayBuffer(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result.buffer;
}

type EnquiryMatch = { id: string; opportunity_id: string; customer_progress: string; status: string; stage: string };

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Same-origin upload required." }, 403);
  if (!request.headers.get("content-type")?.toLowerCase().includes("multipart/form-data")) return json({ error: "Choose bill files and try again." }, 415);
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_REQUEST_BYTES) return json({ error: "The upload is too large. Send up to five files at a time." }, 413);
  try {
    const raw = await readBoundedBody(request, MAX_REQUEST_BYTES);
    if (!raw) return json({ error: "The upload is too large. Send up to five files at a time." }, 413);
    const form = await new Response(raw, { headers: { "content-type": request.headers.get("content-type") || "" } }).formData();
    const reference = String(form.get("reference") || "").trim().toUpperCase();
    const email = String(form.get("email") || "").trim().toLowerCase();
    const storageConsent = form.get("storage_consent") === "yes";
    const pdfTextConsent = form.get("pdf_text_extraction_consent") === "yes";
    const honeypot = String(form.get("website") || "").trim();
    if (!/^EWM-[0-9A-F]{10}$/.test(reference) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "Check the enquiry reference and email address." }, 400);
    }
    if (!storageConsent) return json({ error: "Please agree to the bill-document storage notice before uploading." }, 400);
    if (pdfTextConsent && !form.getAll("files").some(item => item instanceof File && item.type === "application/pdf" && item.size > 0)) return json({ error: "The optional text-conversion consent applies to PDF files only. Select a PDF or leave that option unchecked." }, 400);
    if (honeypot) return json({ error: "Please reload the upload page and try again." }, 400);

    const enquiry = await env.DB.prepare(`
      SELECT e.id, e.opportunity_id, e.customer_progress, e.status, o.stage
      FROM enquiries e JOIN opportunities o ON o.id = e.opportunity_id
      WHERE upper(e.reference) = ? AND lower(e.email) = ? LIMIT 1
    `).bind(reference, email).first<EnquiryMatch>();
    if (!enquiry) return json({ error: "We could not match that reference and email. Check both details and try again." }, 404);
    const closedStages = new Set(["closed", "closed_not_proceeding", "declined", "complete"]);
    if (closedStages.has(String(enquiry.status ?? "").toLowerCase()) ||
        closedStages.has(String(enquiry.stage ?? "").toLowerCase())) {
      return json({ error: "This enquiry has been closed. Please submit a new enquiry before uploading bill pages." }, 409);
    }

    const uploads = form.getAll("files").filter((item): item is File => item instanceof File && item.size > 0);
    if (!uploads.length) return json({ error: "Choose at least one PDF or clear photo of the bill." }, 400);
    if (uploads.length > MAX_FILES_PER_REQUEST) return json({ error: "Upload up to five files at a time." }, 413);

    const existingCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM bill_documents WHERE enquiry_id = ?")
      .bind(enquiry.id).first<{ count: number }>();
    if (Number(existingCount?.count || 0) + uploads.length > MAX_FILES_PER_ENQUIRY) {
      return json({ error: "This enquiry has reached the 20-file limit. Email any remaining pages to Mark with the reference in the subject." }, 413);
    }

    const prepared: Array<{ id: string; filename: string; mime: string; size: number; hash: string; bytes: ArrayBuffer }> = [];
    const seen = new Set<string>();
    for (const file of uploads) {
      if (file.size > MAX_FILE_BYTES) return json({ error: `${cleanFilename(file.name)} is over 1.8 MB. Email that file to Mark with the reference in the subject.` }, 413);
      const bytes = await file.arrayBuffer();
      const view = new Uint8Array(bytes);
      const mime = detectBillDocumentType(view, file.type, file.name);
      if (!mime) return json({ error: `${cleanFilename(file.name)} is not a supported PDF, JPEG, PNG, WebP or verified HEIC/HEIF file.` }, 415);
      const hash = toHex(await crypto.subtle.digest("SHA-256", bytes));
      if (!seen.has(hash)) {
        seen.add(hash);
        prepared.push({ id: crypto.randomUUID(), filename: cleanFilename(file.name), mime, size: file.size, hash, bytes });
      }
    }

    const newFiles: typeof prepared = [];
    const existingPdfIds = new Map<string, string>();
    for (const file of prepared) {
      const duplicate = await env.DB.prepare("SELECT id FROM bill_documents WHERE enquiry_id = ? AND sha256 = ? LIMIT 1")
        .bind(enquiry.id, file.hash).first<{ id: string }>();
      if (!duplicate) newFiles.push(file);
      else if (file.mime === "application/pdf") existingPdfIds.set(file.hash, duplicate.id);
    }

    const occurredAt = new Date().toISOString();
    const manifest = newFiles.map(file => ({ id: file.id, filename: file.filename, mime_type: file.mime, byte_size: file.size, sha256: file.hash }));
    const pdfTextConsentFiles = pdfTextConsent ? prepared.filter(file => file.mime === "application/pdf").map(file => ({ id: existingPdfIds.get(file.hash) ?? newFiles.find(created => created.hash === file.hash)?.id, sha256: file.hash })) : [];
    const validConsentFiles = pdfTextConsentFiles.filter((file): file is { id: string; sha256: string } => Boolean(file.id));
    const statements: D1PreparedStatement[] = [
      env.DB.prepare("UPDATE enquiries SET bill_storage_consent = 1, bill_storage_consent_recorded_at = ? WHERE id = ?")
        .bind(occurredAt, enquiry.id),
      ...newFiles.map(file => env.DB.prepare(`
        INSERT INTO bill_documents (id, enquiry_id, filename, mime_type, byte_size, sha256, file_bytes)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(enquiry_id, sha256) DO NOTHING
      `).bind(file.id, enquiry.id, file.filename, file.mime, file.size, file.hash, file.bytes)),
      env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), enquiry.id, enquiry.opportunity_id, "customer_bill_documents_received", `${newFiles.length} bill document${newFiles.length === 1 ? "" : "s"} received through the secure upload`, JSON.stringify({ source: "public_bill_upload", consent_scope: "store_bill_documents_for_requested_assessment", consent_text_version: "bill-document-storage-v1", consent_recorded_at: occurredAt, pdf_text_extraction_consent: validConsentFiles.length > 0, pdf_text_extraction_consent_scope: validConsentFiles.length ? "customer_selected_pdf_text_conversion_for_owner_review" : null, pdf_text_extraction_consent_text_version: validConsentFiles.length ? "pdf-text-conversion-v1" : null, pdf_text_extraction_consent_recorded_at: validConsentFiles.length ? occurredAt : null, pdf_text_extraction_consent_files: validConsentFiles, reference, files: manifest, duplicate_files_skipped: uploads.length - newFiles.length }), occurredAt),
    ];
    if (newFiles.length > 0 && ["bill_needed", "missing_pages"].includes(enquiry.customer_progress)) {
      statements.push(
        env.DB.prepare("UPDATE enquiries SET customer_progress = 'bill_received_processing', customer_progress_updated_at = ? WHERE id = ?")
          .bind(occurredAt, enquiry.id),
        env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), enquiry.id, enquiry.opportunity_id, "customer_progress_updated", "Customer bill received; awaiting owner review", JSON.stringify({ source: "public_bill_upload", from: enquiry.customer_progress, to: "bill_received_processing", trigger: "new_customer_bill_document" }), occurredAt),
      );
    }
    await env.DB.batch(statements);
    return json({ ok: true, received: newFiles.length, duplicates_skipped: uploads.length - newFiles.length, reference }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    if (message.includes("EWM_BILL_STORAGE_LIMIT")) return json({ error: "Secure upload storage is at its current limit. Please email the bill to Mark with the enquiry reference in the subject." }, 507);
    console.error("Bill document upload failed", message);
    return json({ error: "The upload could not be saved. Please retry or email the bill to Mark with the enquiry reference in the subject." }, 503);
  }
};
