import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth.ts";
import { parseBillReviewCandidates } from "./_bill-review.js";

const MAX_FILE_BYTES = 1_800_000;
const MAX_OUTPUT_CHARS = 60_000;
const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" },
});

type StoredDocument = { id: string; enquiry_id: string; opportunity_id: string; filename: string; mime_type: string; byte_size: number; sha256: string; file_bytes?: number[] };
type ConsentDetails = { pdf_text_extraction_consent_files?: Array<{ id?: unknown; sha256?: unknown }> };

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), value => value.toString(16).padStart(2, "0")).join("");
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!isOwnerApplicationHost(url.hostname) || !(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  if (request.headers.get("origin") !== url.origin) return json({ error: "Same-origin request required." }, 403);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return json({ error: "Invalid request." }, 415);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 1024) return json({ error: "Request is too large." }, 413);
  let body: { document_id?: unknown };
  try { body = JSON.parse(raw) as { document_id?: unknown }; } catch { return json({ error: "Invalid request." }, 400); }
  const id = typeof body.document_id === "string" ? body.document_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Choose a valid PDF." }, 400);
  if (!env.AI) return json({ error: "PDF text conversion is not enabled yet. Ask the site owner to add the Cloudflare Pages Workers AI binding named AI and redeploy." }, 503);

  try {
    const document = await env.DB.prepare("SELECT d.id, d.enquiry_id, e.opportunity_id, d.filename, d.mime_type, d.byte_size, d.sha256, d.file_bytes FROM bill_documents d JOIN enquiries e ON e.id = d.enquiry_id WHERE d.id = ? LIMIT 1")
      .bind(id).first<StoredDocument>();
    if (!document?.file_bytes) return json({ error: "PDF not found." }, 404);
    if (document.mime_type !== "application/pdf" || document.byte_size > MAX_FILE_BYTES) return json({ error: "Only PDFs up to 1.8 MB can be converted." }, 415);
    const bytes = new Uint8Array(document.file_bytes);
    if (bytes.byteLength !== document.byte_size || bytes.byteLength < 5 || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return json({ error: "The stored PDF failed its file integrity check." }, 422);
    const actualHash = toHex(await crypto.subtle.digest("SHA-256", bytes));
    if (actualHash !== document.sha256) return json({ error: "The stored PDF failed its integrity check." }, 422);

    const consentRows = await env.DB.prepare("SELECT details_json FROM activity_events WHERE enquiry_id = ? AND event_type = 'customer_bill_documents_received' ORDER BY occurred_at DESC LIMIT 200")
      .bind(document.enquiry_id).all<{ details_json: string | null }>();
    const consented = (consentRows.results ?? []).some(row => {
      try {
        const detail = JSON.parse(row.details_json || "{}") as ConsentDetails;
        return (detail.pdf_text_extraction_consent_files ?? []).some(file => file.id === document.id && file.sha256 === document.sha256);
      } catch { return false; }
    });
    if (!consented) return json({ error: "This PDF has no recorded customer opt-in for text conversion." }, 403);

    const result = await env.AI.toMarkdown(
      { name: "customer-bill.pdf", blob: new Blob([bytes], { type: "application/pdf" }) },
      { conversionOptions: { output: { format: "text" }, pdf: { metadata: false } } },
    );
    const converted = Array.isArray(result) ? result[0] : result;
    if (!converted || converted.format !== "text" || typeof converted.data !== "string") {
      const occurredAt = new Date().toISOString();
      await env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), document.enquiry_id, document.opportunity_id, "owner_bill_text_extraction_failed", "Owner-started PDF text conversion failed", JSON.stringify({ source: "owner_crm", document_id: document.id, sha256: document.sha256, error_code: "conversion_failed" }), occurredAt).run();
      return json({ error: "Cloudflare could not extract readable PDF text. Review the original file manually." }, 422);
    }
    const convertedAt = new Date().toISOString();
    const output = converted.data.slice(0, MAX_OUTPUT_CHARS);
    const billReview = parseBillReviewCandidates(output);
    await env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), document.enquiry_id, document.opportunity_id, "owner_bill_text_extraction_completed", "Owner converted an opted-in PDF for manual review", JSON.stringify({ source: "owner_crm", document_id: document.id, sha256: document.sha256, conversion_service: "cloudflare_markdown_conversion", conversion_options: "text_no_pdf_metadata", output_character_count: output.length, output_truncated: converted.data.length > MAX_OUTPUT_CHARS, automatic_assessment: false, tariff_verification: false, arithmetic_verification: false, candidate_arithmetic_status: billReview.candidate_arithmetic_check.status }), convertedAt).run();
    return json({ ok: true, document_id: document.id, text: output, character_count: output.length, truncated: converted.data.length > MAX_OUTPUT_CHARS, converted_at: convertedAt, owner_review_required: true, assessment_verified: false, bill_review: billReview }, 200);
  } catch (error) {
    console.error("Bill text extraction failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "PDF text conversion failed. Review the original file manually." }, 503);
  }
};

