import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { isAuthorizedOwnerEmail } from "../../functions/owner-email.mjs";

const source = readFileSync(new URL("../../crm.js", import.meta.url), "utf8").replace(/\r\n/g,"\n");
const start = source.indexOf("function ownerCrmStatus(");
assert.notEqual(start, -1, "missing owner status formatter");
const end = source.indexOf("\n}\n", start);
assert.notEqual(end, -1, "unterminated owner status formatter");
const formatterSource = source.slice(start, end + 2);
const ownerCrmStatus = vm.runInNewContext(formatterSource + "\nownerCrmStatus");

test("owner CRM status displays the email accepted by the protected API", () => {
  assert.equal(
    ownerCrmStatus(" mark@energywithmark.com.au ", 0),
    "Signed in as mark@energywithmark.com.au. 0 recent enquiries shown. Bill files are owner-only downloads. Updates are recorded in the customer timeline; no email is sent from this page.",
  );
});

test("status remains usable if an older API response omits the owner field", () => {
  assert.equal(
    ownerCrmStatus(undefined, 2),
    "2 recent enquiries shown. Bill files are owner-only downloads. Updates are recorded in the customer timeline; no email is sent from this page.",
  );
  assert.ok(source.includes("statusNode.textContent = ownerCrmStatus(body.owner, enquiries.length);"));
});

const authSource = readFileSync(new URL("../../functions/_auth.ts", import.meta.url), "utf8");

test("the exact confirmed owner email is accepted regardless of case or surrounding whitespace", () => {
  assert.equal(isAuthorizedOwnerEmail("mark@energywithmark.com.au"), true);
  assert.equal(isAuthorizedOwnerEmail(" MARK@ENERGYWITHMARK.COM.AU "), true);
});

test("other identities, including the typo address, are rejected", () => {
  for (const email of ["unauthorised-fixture-1@example.org", "mark@eenergywithmark.com.au", "mark@example.com", "", null]) {
    assert.equal(isAuthorizedOwnerEmail(email), false);
  }
});

test("the protected API still verifies the signed Access identity and no longer depends on a per-environment email variable", () => {
  assert.ok(authSource.includes("isAuthorizedOwnerEmail(claims.email)"));
  assert.ok(authSource.includes("crypto.subtle.verify"));
  assert.ok(authSource.includes("claims.aud.includes(audience)"));
  assert.ok(authSource.includes("claims.iss !=="));
  assert.ok(authSource.includes("claims.exp <= now"));
  assert.equal(authSource.includes("OWNER_EMAIL"), false);
});

test("saved assessment owner review cannot widen or collapse the CRM grid", () => {
  const css = readFileSync(new URL("../../crm.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../../crm/index.html", import.meta.url), "utf8");
  assert.match(css, /\.crm-list\{grid-template-columns:minmax\(0,1fr\)\}/,
    "the CRM grid track must be allowed to shrink with its container");
  assert.match(css, /\.crm-assessment-manifest\{[^}]*max-width:100%[^}]*overflow:auto[^}]*white-space:pre-wrap[^}]*overflow-wrap:anywhere/s,
    "the optional technical JSON must wrap and scroll inside its card");
  assert.match(css, /\.crm-assessment-decision-card[^\{]*\{min-width:0;max-width:100%\}/,
    "the returned report card must not force intrinsic page width");
  assert.match(html, /crm\.css\?v=20261106-[a-z0-9-]+/,
    "a cached older stylesheet must not survive the layout repair");
  assert.match(source, /manifestView\.textContent=JSON\.stringify\(manifest,null,2\)/,
    "the detailed JSON continues to be read-only and remains available");
});
