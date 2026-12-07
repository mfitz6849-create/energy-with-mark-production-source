import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../../functions/api/crm/bill-text-extract.ts";
import { isOwnerApplicationHost } from "../../functions/_auth.ts";
import { AUTHORIZED_OWNER_EMAIL } from "../../functions/owner-email.mjs";

const ownerEmail = AUTHORIZED_OWNER_EMAIL;
const teamDomain = "ewmtest.cloudflareaccess.com";
const audience = "test-access-audience";
const documentId = "f64d26b4-43f7-4c22-88a6-885c6204d7d0";
const pdfBytes = new TextEncoder().encode("%PDF-1.4\nSynthetic test-only bill.\n%%EOF");
const keyPair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const publicJwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid: "test-owner-key" };

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

const encodeJson = value => b64url(new TextEncoder().encode(JSON.stringify(value)));
const tokenPayload = `${encodeJson({ alg: "RS256", kid: publicJwk.kid, typ: "JWT" })}.${encodeJson({
  iss: `https://${teamDomain}`, aud: [audience], email: ownerEmail,
  exp: Math.floor(Date.now() / 1000) + 3600, nbf: Math.floor(Date.now() / 1000) - 5,
})}`;
const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(tokenPayload)));
const ownerToken = `${tokenPayload}.${b64url(signature)}`;

globalThis.fetch = async () => Response.json({ keys: [publicJwk] });

async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
}

function makeEnv({ consented = true, bytes = pdfBytes, hash = null, consentHash = null, conversionResult = null } = {}) {
  const calls = { queries: [], activity: [], ai: [] };
  const document = {
    id: documentId, enquiry_id: "synthetic-enquiry", opportunity_id: "synthetic-opportunity",
    filename: "synthetic-bill.pdf", mime_type: "application/pdf", byte_size: bytes.length,
    sha256: hash ?? "", file_bytes: Array.from(bytes),
  };
  const env = {
    CF_ACCESS_TEAM_DOMAIN: teamDomain,
    CF_ACCESS_AUD: audience,
    DB: {
      prepare(sql) {
        const statement = {
          sql, values: [],
          bind(...values) { this.values = values; return this; },
          async first() { calls.queries.push(sql); return document; },
          async all() {
            calls.queries.push(sql);
            return { results: consented ? [{ details_json: JSON.stringify({ pdf_text_extraction_consent_files: [{ id: documentId, sha256: consentHash ?? document.sha256 }] }) }] : [] };
          },
          async run() { calls.activity.push(JSON.parse(this.values[5])); return { meta: { changes: 1 } }; },
        };
        return statement;
      },
    },
    AI: {
      async toMarkdown(file, options) {
        calls.ai.push({ file, options });
        return conversionResult ?? { format: "text", data: "Synthetic test-only bill: $120.00, 420 kWh." };
      },
    },
  };
  return { env, calls, document };
}

function makeRequest({ host = "energywithmark.com.au", origin = `https://${host}`, token = ownerToken } = {}) {
  return new Request(`https://${host}/api/crm/bill-text-extract`, {
    method: "POST",
    headers: { "content-type": "application/json", origin, "cf-access-jwt-assertion": token },
    body: JSON.stringify({ document_id: documentId }),
  });
}

test("owner-host allowlist includes this Pages project's root and preview domains only", () => {
  assert.equal(isOwnerApplicationHost("energywithmark.com.au"), true);
  assert.equal(isOwnerApplicationHost("energy-with-mark-business.pages.dev"), true);
  assert.equal(isOwnerApplicationHost("codex-preview.energy-with-mark-business.pages.dev"), true);
  assert.equal(isOwnerApplicationHost("hash123.energy-with-mark-business.pages.dev"), true);
  assert.equal(isOwnerApplicationHost("other-project.pages.dev"), false);
  assert.equal(isOwnerApplicationHost("energy-with-mark-business.pages.dev.attacker.invalid"), false);
  assert.equal(isOwnerApplicationHost("evilenergy-with-mark-business.pages.dev"), false);
});

test("PDF conversion rejects non-owner requests before reading CRM records", async () => {
  const { env, calls } = makeEnv();
  const response = await onRequestPost({ request: makeRequest({ token: "forged.token.value" }), env });
  assert.equal(response.status, 401);
  assert.equal(calls.queries.length, 0);
  assert.equal(calls.ai.length, 0);
});

test("PDF conversion rejects cross-origin owner requests before reading documents", async () => {
  const { env, calls } = makeEnv();
  const response = await onRequestPost({ request: makeRequest({ origin: "https://attacker.example" }), env });
  assert.equal(response.status, 403);
  assert.equal(calls.queries.length, 0);
  assert.equal(calls.ai.length, 0);
});

test("owner-authenticated Pages Preview can use bill conversion while unrelated hosts and invalid JWTs stay blocked", async () => {
  const preview = makeEnv({ hash: await sha256(pdfBytes) });
  const accepted = await onRequestPost({
    request: makeRequest({ host: "codex-preview.energy-with-mark-business.pages.dev" }),
    env: preview.env,
  });
  assert.equal(accepted.status, 200);
  assert.equal(preview.calls.ai.length, 1);

  const invalidOwner = makeEnv({ hash: await sha256(pdfBytes) });
  const rejectedToken = await onRequestPost({
    request: makeRequest({ host: "codex-preview.energy-with-mark-business.pages.dev", token: "forged.token.value" }),
    env: invalidOwner.env,
  });
  assert.equal(rejectedToken.status, 401);
  assert.equal(invalidOwner.calls.queries.length, 0);
  assert.equal(invalidOwner.calls.ai.length, 0);

  const unrelatedHost = makeEnv({ hash: await sha256(pdfBytes) });
  const rejectedHost = await onRequestPost({
    request: makeRequest({ host: "energy-with-mark-business.pages.dev.attacker.invalid" }),
    env: unrelatedHost.env,
  });
  assert.equal(rejectedHost.status, 401);
  assert.equal(unrelatedHost.calls.queries.length, 0);
  assert.equal(unrelatedHost.calls.ai.length, 0);
});

test("PDF conversion requires file-specific consent and an intact stored document", async () => {
  const noConsent = makeEnv({ consented: false, hash: await sha256(pdfBytes) });
  const consentResponse = await onRequestPost({ request: makeRequest(), env: noConsent.env });
  assert.equal(consentResponse.status, 403);
  assert.equal(noConsent.calls.ai.length, 0);

  const wrongHashConsent = makeEnv({ hash: await sha256(pdfBytes), consentHash: "f".repeat(64) });
  const staleConsentResponse = await onRequestPost({ request: makeRequest(), env: wrongHashConsent.env });
  assert.equal(staleConsentResponse.status, 403);
  assert.equal(wrongHashConsent.calls.ai.length, 0);

  const badHash = makeEnv({ hash: "0".repeat(64) });
  const integrityResponse = await onRequestPost({ request: makeRequest(), env: badHash.env });
  assert.equal(integrityResponse.status, 422);
  assert.equal(badHash.calls.ai.length, 0);
});

test("owner conversion sends only the opted-in synthetic PDF, omits PDF metadata, and audits metadata only", async () => {
  const data = "Retailer: Synthetic Power\nTotal usage: 420 kWh\nTotal usage: 430 kWh";
  const { env, calls, document } = makeEnv({ hash: await sha256(pdfBytes), conversionResult: { format: "text", data } });
  const response = await onRequestPost({ request: makeRequest(), env });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.text, data);
  assert.equal(body.owner_review_required, true);
  assert.equal(body.assessment_verified, false);
  assert.equal(calls.ai.length, 1);
  assert.equal(calls.ai[0].file.name, "customer-bill.pdf");
  assert.equal(calls.ai[0].options.conversionOptions.pdf.metadata, false);
  assert.equal(calls.ai[0].options.conversionOptions.output.format, "text");
  assert.equal(calls.activity.length, 1);
  assert.equal(calls.activity[0].document_id, document.id);
  assert.equal(calls.activity[0].sha256, document.sha256);
  assert.equal(calls.activity[0].output_character_count, data.length);
  assert.equal(body.bill_review.conflicting_fields.includes("total_usage_kwh"), true);
  assert.equal(body.bill_review.fields.total_usage_kwh[0].status, "conflicting_candidates");
  assert.equal(JSON.stringify(calls.activity).includes("Retailer: Synthetic Power"), false);
  assert.equal(JSON.stringify(calls.activity).includes("Total usage:"), false);
  assert.equal(JSON.stringify(calls.activity).includes("420"), false);
  assert.equal(JSON.stringify(calls.activity).includes("430"), false);
});

test("unreadable PDF conversion records a sanitized failure and does not expose provider text", async () => {
  const { env, calls } = makeEnv({ hash: await sha256(pdfBytes), conversionResult: { format: "error", error: "provider-private-detail" } });
  const response = await onRequestPost({ request: makeRequest(), env });
  const body = await response.json();
  assert.equal(response.status, 422);
  assert.match(body.error, /Review the original file manually/);
  assert.equal(calls.activity[0].error_code, "conversion_failed");
  assert.equal(JSON.stringify(calls.activity).includes("provider-private-detail"), false);
});

