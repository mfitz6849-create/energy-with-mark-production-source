export async function decodeProposalPdf(encoded, expectedSha256) {
  if (typeof encoded !== "string" || encoded.length === 0 || encoded.length > 2_400_000
      || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
    return { ok: false, error: "Attach the exact reviewed OpenSolar proposal PDF (maximum 1.8 MB)." };
  }
  let bytes;
  try {
    const binary = atob(encoded);
    bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  } catch {
    return { ok: false, error: "The proposal PDF could not be decoded." };
  }
  if (!bytes.length || bytes.byteLength > 1_800_000 || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
    return { ok: false, error: "The exact proposal file must be a valid PDF no larger than 1.8 MB." };
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  if (typeof expectedSha256 !== "string" || sha256 !== expectedSha256.toLowerCase()) {
    return { ok: false, error: "The selected PDF does not match the reviewed SHA-256 checksum." };
  }
  return { ok: true, bytes, sha256 };
}
