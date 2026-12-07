import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../../functions/_auth.ts", import.meta.url), "utf8");
test("Access JWT identity, audience, expiry and RSA signature are still checked every request", () => {
  for (const required of ["claims.iss !==", "claims.aud.includes(audience)", "claims.exp <= now", "isAuthorizedOwnerEmail(claims.email)", "crypto.subtle.verify", "RSASSA-PKCS1-v1_5"]) assert.ok(source.includes(required), required);
  assert.ok(source.includes("const token = request.headers.get(\"cf-access-jwt-assertion\")"));
  assert.equal(source.includes("OWNER_EMAIL"), false);
});
test("Only imported public keys are cached; JWT tokens and identity decisions are never cached", () => {
  assert.match(source,/publicKeyCache = new Map<string, Promise<CryptoKey>>/);
  assert.match(source,/getImportedPublicKey\(teamDomain, jwk\)/);
  assert.match(source,/jwk\.n \?\? ""/);
  assert.match(source,/jwk\.e \?\? ""/);
  assert.match(source,/publicKeyCache\.delete\(identity\)/);
  assert.ok(!source.includes("validatedTokenCache"));
  assert.ok(!source.includes("validatedSessionCache"));
});
test("Linear byte decoding replaces callback-heavy JWT signature conversion", () => {
  assert.ok(source.includes("new Uint8Array(raw.length)"));
  assert.ok(source.includes("bytes[i] = raw.charCodeAt(i)"));
  assert.equal(source.includes("Uint8Array.from(raw"), false);
});
