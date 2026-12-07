import test, { after } from "node:test";
import assert from "node:assert/strict";
import { requireOwner } from "../../../functions/_auth.ts";

const ownerEmail = "mark@energywithmark.com.au";
const teamDomain = "twilight-surf-e3f8.cloudflareaccess.com";
const audience = "ewm-owner-app-audience";
const crypto = globalThis.crypto;
const pair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
publicJwk.kid = "ewm-owner-test-key";
publicJwk.alg = "RS256";
publicJwk.use = "sig";
const originalFetch = globalThis.fetch;
let jwksReads = 0;

globalThis.fetch = async url => {
  assert.equal(String(url), `https://${teamDomain}/cdn-cgi/access/certs`);
  jwksReads += 1;
  return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200, headers: { "content-type": "application/json" } });
};
after(() => { globalThis.fetch = originalFetch; });

const env = { CF_ACCESS_TEAM_DOMAIN: teamDomain, CF_ACCESS_AUD: audience };
const now = Math.floor(Date.now() / 1000);
const defaults = {
  aud: [audience],
  email: ownerEmail,
  exp: now + 300,
  iss: `https://${teamDomain}`,
  nbf: now - 1,
};

async function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

async function makeToken(claimOverrides = {}, headerOverrides = {}) {
  const header = { alg: "RS256", kid: publicJwk.kid, ...headerOverrides };
  const claims = { ...defaults, ...claimOverrides };
  const encodedHeader = await encode(header);
  const encodedClaims = await encode(claims);
  const signingInput = `${encodedHeader}.${encodedClaims}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signingInput));
  return `${signingInput}.${Buffer.from(signature).toString("base64url")}`;
}

async function authorize(token) {
  const request = new Request("https://energywithmark.com.au/api/crm/enquiries", {
    headers: { "cf-access-jwt-assertion": token },
  });
  return requireOwner(request, env);
}

test("accepts a correctly signed Access token for the exact configured owner and audience", async () => {
  const result = await authorize(await makeToken());
  assert.deepEqual(result, { email: ownerEmail });
  assert.equal(jwksReads, 1);
});

test("rejects incorrect identity, issuer, audience, algorithm, key id, validity window and signature", async () => {
  const invalid = [
    await makeToken({ email: "unauthorised-fixture-1@example.org" }),
    await makeToken({ email: "mark@eenergywithmark.com.au" }),
    await makeToken({ iss: "https://wrong.cloudflareaccess.com" }),
    await makeToken({ aud: ["wrong-audience"] }),
    await makeToken({ aud: audience }),
    await makeToken({ exp: now }),
    await makeToken({ nbf: now + 60 }),
    await makeToken({}, { alg: "HS256" }),
    await makeToken({}, { kid: "unknown-key" }),
  ];
  const validToken = await makeToken();
  const parts = validToken.split(".");
  const signature = Buffer.from(parts[2], "base64url");
  signature[0] ^= 1;
  invalid.push(`${parts[0]}.${parts[1]}.${signature.toString("base64url")}`);
  for (const token of invalid) assert.equal(await authorize(token), null);
});
