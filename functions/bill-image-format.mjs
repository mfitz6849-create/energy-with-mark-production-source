const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis"]);

function brands(bytes) {
  if (bytes.length < 16 || new TextDecoder().decode(bytes.slice(4, 8)) !== "ftyp") return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxSize = view.getUint32(0);
  if (boxSize < 16 || boxSize > bytes.length) return [];
  const result = [];
  for (let offset = 8; offset + 4 <= Math.min(boxSize, 128); offset += 4) {
    result.push(new TextDecoder().decode(bytes.slice(offset, offset + 4)));
  }
  return result;
}

function heifMime(bytes, declaredMime, filename) {
  const mime = String(declaredMime || "").toLowerCase();
  const name = String(filename || "").toLowerCase();
  const indicated = mime === "image/heic" || mime === "image/heif" || mime === "application/octet-stream" || name.endsWith(".heic") || name.endsWith(".heif");
  if (!indicated) return null;
  const fileBrands = brands(bytes);
  if (fileBrands.some(brand => HEIC_BRANDS.has(brand))) return "image/heic";
  if (fileBrands.includes("heif")) return "image/heif";
  if (fileBrands.includes("mif1") && !fileBrands.includes("avif") && (mime === "image/heif" || name.endsWith(".heif"))) return "image/heif";
  return null;
}

export function matchesBillDocumentType(bytes, mime) {
  if (mime === "application/pdf") return bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  if (mime === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (mime === "image/webp") return bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  if (mime === "image/heic" || mime === "image/heif") return heifMime(bytes, mime, mime === "image/heic" ? "file.heic" : "file.heif") === mime;
  return false;
}

export function detectBillDocumentType(bytes, declaredMime, filename) {
  const mime = String(declaredMime || "").toLowerCase();
  if (["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(mime) && matchesBillDocumentType(bytes, mime)) return mime;
  return heifMime(bytes, mime, filename);
}
