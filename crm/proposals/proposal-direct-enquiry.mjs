// Deep-link support only selects an enquiry ID. It cannot authorise the ID:
// existing server owner authentication and Preview policy remain authoritative.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function exactEnquiryFromLocation(search) {
  if (typeof search !== "string") return null;
  try {
    const params = new URLSearchParams(search);
    if (params.size !== 1 || !params.has("enquiry")) return null;
    const id = params.get("enquiry");
    return id && UUID.test(id) ? id : null;
  } catch {
    return null;
  }
}
export function isIsolatedPagesPreviewHost(host) {
  return typeof host === "string" &&
    /^(?:[a-z0-9-]+\.)+energy-with-mark-business\.pages\.dev$/i.test(host);
}
