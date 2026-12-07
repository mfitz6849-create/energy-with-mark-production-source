import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../../functions/api/crm/calendar/_oauth.js", import.meta.url), "utf8");
const crmPage = await readFile(new URL("../../crm/index.html", import.meta.url), "utf8");
const crmScript = await readFile(new URL("../../crm.js", import.meta.url), "utf8");
const statusSource = await readFile(new URL("../../functions/api/crm/calendar/status.ts", import.meta.url), "utf8");
const callbackSource = await readFile(new URL("../../functions/api/crm/calendar/callback.ts", import.meta.url), "utf8");
const oauth = await import("../../functions/api/crm/calendar/_oauth.js");

test("Calendar authorization requests owner identity, busy availability and events on the owner's calendar", () => {
  const state = oauth.createOAuthState();
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  const url = new URL(oauth.buildAuthorizationUrl("client-id", state));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("redirect_uri"), "https://energywithmark.com.au/api/crm/calendar/callback");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("state"), state);
  const scopes = url.searchParams.get("scope").split(" ");
  assert.deepEqual(scopes, [
    "openid",
    "email",
    "https://www.googleapis.com/auth/calendar.events.freebusy",
    "https://www.googleapis.com/auth/calendar.events.owned",
  ]);
  assert.ok(!scopes.some(scope => /calendar\.events$|calendar\.readonly$|\/auth\/calendar$/i.test(scope)));
});

test("state cookie parsing and comparison reject missing or mismatched state", () => {
  const request = new Request("https://energywithmark.com.au/api/crm/calendar/callback", {
    headers: { cookie: "other=value; ewm_google_calendar_state=abc123" },
  });
  assert.equal(oauth.cookieValue(request, "ewm_google_calendar_state"), "abc123");
  assert.equal(oauth.cookieValue(request, "missing"), "");
  assert.equal(oauth.constantTimeEqual("abc123", "abc123"), true);
  assert.equal(oauth.constantTimeEqual("abc123", "abc124"), false);
  assert.equal(oauth.constantTimeEqual("abc123", "short"), false);
});

test("refresh token encryption round-trips and rejects tampering or a different key", async () => {
  const result = await oauth.encryptRefreshToken("refresh-token-test-value", "test-key");
  assert.notEqual(result.ciphertext, "refresh-token-test-value");
  assert.equal(await oauth.decryptRefreshToken(result.ciphertext, result.iv, "test-key"), "refresh-token-test-value");
  await assert.rejects(oauth.decryptRefreshToken(result.ciphertext, result.iv, "wrong-key"));
  const changed = result.ciphertext.slice(0, -2) + (result.ciphertext.endsWith("AA") ? "BB" : "AA");
  await assert.rejects(oauth.decryptRefreshToken(changed, result.iv, "test-key"));
});

test("CRM calendar controls are owner-host-only and explain customer-authorized booking", () => {
  assert.match(crmPage, /id="calendar-connect"/);
  assert.match(crmPage, /id="calendar-check"/);
  assert.match(crmScript, /location\.hostname\.toLowerCase\(\) !== "energywithmark\.com\.au"/);
  // Preview cannot connect to or fetch from the Production Google Calendar.
  assert.match(crmScript, /calendarConnectNode\.removeAttribute\("href"\)/);
  assert.match(crmScript, /calendarConnectNode\.setAttribute\("aria-disabled", "true"\)/);
  assert.match(crmScript, /calendarConnectNode\.textContent = "Calendar unavailable in Preview"/);
  assert.match(crmScript, /Live Calendar availability is disabled in Preview/);
  // The owner CRM builds a same-origin availability URL with start/end query parameters.
  // Check the active concatenation form rather than a removed template literal.
  assert.match(crmScript, /new URLSearchParams\(\{ start: start\.toISOString\(\), end: end\.toISOString\(\) \}\)/);
  assert.match(crmScript, /fetch\(CALENDAR_API_BASE \+ "\/availability\?" \+ query,/);
  assert.match(crmScript, /credentials: "same-origin"/);
  assert.match(crmScript, /customer-selected appointment creates a calendar event and sends an invitation/);
  assert.match(crmScript, /consultation_booking_enabled/);
  assert.match(statusSource, /consultation_booking_enabled/);
});

test("viewing Calendar status is read-only until the owner completes OAuth", () => {
  const accessTokenMethod = source.slice(source.indexOf("export async function getCalendarAccessToken"));
  const saveMethod = source.slice(source.indexOf("export async function saveCalendarConnection"), source.indexOf("export async function getCalendarAccessToken"));
  assert.doesNotMatch(statusSource, /ensureCalendarTable|CREATE TABLE/);
  assert.doesNotMatch(accessTokenMethod, /ensureCalendarTable/);
  assert.match(statusSource, /connected:false,status:"not_configured",provider_verified_now:false/);
  assert.match(callbackSource, /saveCalendarConnection\(env\.DB/);
  assert.doesNotMatch(callbackSource, /ensureCalendarTable/);
  assert.match(saveMethod, /ensureCalendarTable\(db\)/);
  assert.match(crmScript, /body\.status === "not_configured"/);
});

