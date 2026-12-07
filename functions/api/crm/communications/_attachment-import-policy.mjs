
const STORAGE_SCOPE = "store_bill_documents_for_requested_assessment";
const STORAGE_VERSION = "bill-document-storage-v1";

export function hasBillStorageConsent(detailsJson) {
  try {
    const details = JSON.parse(String(detailsJson ?? ""));
    return details?.consent_scope === STORAGE_SCOPE
      && details?.consent_text_version === STORAGE_VERSION
      && typeof details?.consent_recorded_at === "string"
      && Number.isFinite(Date.parse(details.consent_recorded_at));
  } catch {
    return false;
  }
}

export function detectBillDocumentMime(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input ?? []);
  if (bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF"
    && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export function cleanInboundAttachmentFilename(value) {
  const basename = String(value ?? "").split(/[\\/]/).pop() ?? "";
  return basename.replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^\p{L}\p{N} ._()-]/gu, "_")
    .trim().slice(0, 180) || "customer-bill";
}
