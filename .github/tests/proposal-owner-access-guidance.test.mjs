import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8");
const start = source.indexOf("function ownerAccessMessage");
const end = source.indexOf("\nclass OwnerAccessError", start);
assert.notEqual(start, -1, "owner access guidance helper exists");
assert.notEqual(end, -1, "helper has a stable end boundary");
const helper = source.slice(start, end);
const context = vm.createContext({});
vm.runInContext(`${helper}\nglobalThis.format = (message, fallback) => ownerAccessMessage(new Error(message), fallback);\nglobalThis.formatFallback = fallback => ownerAccessMessage(null, fallback);`, context);

test("owner access failure gives a safe sign-in instruction without customer details", () => {
  const message = context.format("Owner access required.", "fallback");
  assert.match(message, /different email/i);
  assert.match(message, /Sign in to continue/i);
  assert.match(message, /authorised owner email/i);
  assert.match(message, /customer records remain unavailable/i);
  assert.doesNotMatch(message, /mark@|gmail\.com/i);
});

test("non-auth failures retain their original message or fallback", () => {
  assert.equal(context.format("Database unavailable.", "fallback"), "Database unavailable.");
  assert.equal(context.formatFallback("Could not load enquiries."), "Could not load enquiries.");
});

test("owner workspace requests distinguish Access denial and render failures as text", async () => {
  assert.match(source, /response\.status === 401/);
  assert.match(source, /class OwnerAccessError extends Error/);
  assert.ok(source.includes('link.href = `/api/crm/owner-session?return=${encodeURIComponent(returnPath)}`;'));
  assert.doesNotMatch(source, /https:\/\/twilight-surf-e3f8\.cloudflareaccess\.com\/cdn-cgi\/access\/login/);
  const ownerSessionSource = await readFile(new URL("../../functions/api/crm/owner-session.ts", import.meta.url), "utf8");
  assert.ok(ownerSessionSource.includes('new URL(`/cdn-cgi/access/login/${encodeURIComponent(audience)}`, `https://${teamDomain}`)'));
  assert.ok(ownerSessionSource.includes('loginURL.searchParams.set("redirect_url", destination.toString())'));
  assert.doesNotMatch(ownerSessionSource, /searchParams\.set\("kid"/);
  assert.match(source, /target\.textContent = error instanceof Error \? ownerAccessMessage\(error, fallback\) : fallback/);
  assert.match(source, /target\.replaceChildren\(document\.createTextNode/);
  assert.ok((source.match(/showRequestError\(/g) || []).length >= 10);
  assert.doesNotMatch(source, /target\.textContent\s*=\s*error instanceof Error\s*\?\s*error\.message/);
});
