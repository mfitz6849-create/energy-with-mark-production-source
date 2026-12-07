// Read-only Section 3.9-3.12 owner assessment receipt integrity.
// The protected report endpoint verifies its database bytes; the browser also
// checks the exact bytes it receives against the saved report's SHA-256.
// No approval, customer contact, upload or CRM state mutation.
const toHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
export async function verifyStoredAssessmentPdf(response, metadata, digest=crypto.subtle.digest.bind(crypto.subtle)) {
  const expectedSize=Number(metadata?.byte_size);
  const expectedHash=String(metadata?.sha256||"").toLowerCase();
  if(!Number.isSafeInteger(expectedSize)||expectedSize<8||expectedSize>700_000 ||
    !/^[0-9a-f]{64}$/.test(expectedHash))
    return {ok:false,reason:"The saved PDF size or integrity reference is invalid."};
  if(!response||response.status!==200||response.redirected||
    !/^application\/pdf(?:\s*;|$)/i.test(response.headers?.get("content-type")||""))
    return {ok:false,reason:"The saved PDF could not be read in your authenticated session."};
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.byteLength!==expectedSize)
    return {ok:false,reason:"The PDF size differs from the original saved report."};
  if(new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-"||
    !/%%EOF(?:\s*)$/.test(new TextDecoder().decode(bytes.slice(-2048))))
    return {ok:false,reason:"The saved file does not have complete PDF start and end markers."};
  const actual=toHex(new Uint8Array(await digest("SHA-256",bytes)));
  if(actual!==expectedHash)
    return {ok:false,reason:"The downloaded PDF checksum does not match the saved report."};
  return {ok:true,byte_size:bytes.byteLength,sha256:actual};
}
