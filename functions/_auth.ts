import { isAuthorizedOwnerEmail } from "./owner-email.mjs";

type AccessClaims = { aud?: string[]; email?: string; exp?: number; iss?: string; nbf?: number };
type AccessJwk = JsonWebKey & { kid?: string };
type MarkdownConversionResult = { format: "text" | "markdown" | "error"; data?: string; error?: string; name?: string };
type MarkdownConversionBinding = { toMarkdown: (file: { name: string; blob: Blob }, options?: { conversionOptions?: { output?: { format?: "markdown" | "text" }; pdf?: { metadata?: boolean } } }) => Promise<MarkdownConversionResult | MarkdownConversionResult[]> };
export type Env = { DB: D1Database; EWM_MEDIA?: R2Bucket; AI?: MarkdownConversionBinding; CF_ACCESS_TEAM_DOMAIN?: string; CF_ACCESS_AUD?: string; LARK_APP_SECRET?: string; GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; GOOGLE_CALENDAR_TOKEN_KEY?: string; GOOGLE_CALENDAR_ALLOWED_EMAIL?: string; GOOGLE_OAUTH_CLIENT_ID?: string; GOOGLE_OAUTH_CLIENT_SECRET?: string; GOOGLE_OAUTH_TOKEN_KEY?: string; EWM_GOOGLE_ACCOUNT_EMAIL?: string };

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let keySet: { keys: AccessJwk[]; fetchedAt: number } | null = null;
// Isolate-local RSA public keys only. JWTs, sessions and authorisation decisions
// are NEVER cached: the original signature and claims checks run per request.
const publicKeyCache = new Map<string, Promise<CryptoKey>>();

export function isOwnerApplicationHost(host: string): boolean {
  const hostname = host.trim().toLowerCase().replace(/\.$/, "");
  return hostname === "energywithmark.com.au"
    || hostname === "energy-with-mark-business.pages.dev"
    || hostname.endsWith(".energy-with-mark-business.pages.dev");
}


function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function getKeys(teamDomain: string): Promise<AccessJwk[]> {
  if (keySet && Date.now() - keySet.fetchedAt < 6 * 60 * 60 * 1000) return keySet.keys;
  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!response.ok) throw new Error("Access signing keys unavailable");
  const data = await response.json() as { keys?: AccessJwk[] };
  if (!Array.isArray(data.keys)) throw new Error("Access signing keys invalid");
  keySet = { keys: data.keys, fetchedAt: Date.now() };
  return data.keys;
}

async function getImportedPublicKey(domain: string, jwk: AccessJwk): Promise<CryptoKey> {
  // Include the modulus/exponent so a rotated key is never reused by kid alone.
  const identity = `${domain}|${jwk.kid ?? ""}|${jwk.n ?? ""}|${jwk.e ?? ""}`;
  let promise = publicKeyCache.get(identity);
  if (!promise) {
    if (publicKeyCache.size >= 16) publicKeyCache.clear();
    promise = crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    publicKeyCache.set(identity, promise);
    const current = promise;
    void promise.catch(() => { if (publicKeyCache.get(identity) === current) publicKeyCache.delete(identity); });
  }
  return promise;
}

export async function requireOwner(request: Request, env: Env): Promise<{ email: string } | null> {
  const token = request.headers.get("cf-access-jwt-assertion");
  const teamDomain = (env.CF_ACCESS_TEAM_DOMAIN ?? "").trim().replace(/^https:\/\//, "").replace(/\/$/, "");
  const audience = (env.CF_ACCESS_AUD ?? "").trim();
  if (!token || !/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(teamDomain) || !audience) return null;
  try {
    const [encodedHeader, encodedClaims, encodedSignature] = token.split(".");
    if (!encodedHeader || !encodedClaims || !encodedSignature) return null;
    const header = JSON.parse(decoder.decode(decodeBase64Url(encodedHeader))) as { alg?: string; kid?: string };
    if (header.alg !== "RS256" || !header.kid) return null;
    const claims = JSON.parse(decoder.decode(decodeBase64Url(encodedClaims))) as AccessClaims;
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== `https://${teamDomain}` || !Array.isArray(claims.aud) || !claims.aud.includes(audience) || !claims.email || !claims.exp || claims.exp <= now || (claims.nbf && claims.nbf > now)) return null;
    const jwk = (await getKeys(teamDomain)).find(item => item.kid === header.kid);
    if (!jwk) return null;
    const publicKey = await getImportedPublicKey(teamDomain, jwk);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, decodeBase64Url(encodedSignature), encoder.encode(`${encodedHeader}.${encodedClaims}`));
    if (!valid || !isAuthorizedOwnerEmail(claims.email)) return null;
    return { email: claims.email };
  } catch {
    return null;
  }
}
