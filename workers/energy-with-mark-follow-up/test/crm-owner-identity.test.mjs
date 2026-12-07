import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAuthorizedOwnerEmail } from "../../../functions/owner-email.mjs";

const authSource = await readFile(new URL("../../../functions/_auth.ts", import.meta.url), "utf8");

test("accepts only Mark's confirmed owner email, case-insensitively", () => {
  assert.equal(isAuthorizedOwnerEmail("mark@energywithmark.com.au"), true);
  assert.equal(isAuthorizedOwnerEmail(" MARK@ENERGYWITHMARK.COM.AU "), true);
});

test("rejects all other identities, including the inaccessible legacy and typo addresses", () => {
  for (const email of ["unauthorised-fixture-1@example.org", "mark@eenergywithmark.com.au", "other@energywithmark.com.au", "", null]) {
    assert.equal(isAuthorizedOwnerEmail(email), false);
  }
});

test("keeps signed Cloudflare Access validation and binds owner access to the exact allowlist", () => {
  assert.ok(authSource.includes("isAuthorizedOwnerEmail(claims.email)"));
  assert.ok(authSource.includes("crypto.subtle.verify"));
  assert.ok(authSource.includes("claims.aud.includes(audience)"));
  assert.ok(authSource.includes("claims.iss !=="));
  assert.ok(authSource.includes("claims.exp <= now"));
  assert.doesNotMatch(authSource, /OWNER_EMAIL/);
});


test("owner CRM enquiry and assessment brief routes accept approved Pages Preview hosts without relaxing JWT identity checks", async () => {
  const enquiriesRoute = await readFile(new URL("../../../functions/api/crm/enquiries.ts", import.meta.url), "utf8");
  const assessmentBriefRoute = await readFile(new URL("../../../functions/api/crm/assessment-brief.ts", import.meta.url), "utf8");
  for (const source of [enquiriesRoute, assessmentBriefRoute]) {
    assert.match(source, /isOwnerApplicationHost\((?:new URL\(request\.url\)\.hostname|url\.hostname)\)/);
    assert.match(source, /requireOwner\(request, env\)/);
    assert.doesNotMatch(source, /PRODUCTION_HOSTS/);
  }
});
