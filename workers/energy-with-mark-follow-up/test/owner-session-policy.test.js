import assert from "node:assert/strict";
import test from "node:test";
import { ownerReturnPath } from "../../../functions/api/crm/owner-session-policy.mjs";

test("owner login returns to an allowed internal CRM page", () => {
  assert.equal(ownerReturnPath("/crm/"), "/crm/");
  assert.equal(ownerReturnPath("/crm/proposals/"), "/crm/proposals/");
  assert.equal(ownerReturnPath("/crm/communications/"), "/crm/communications/");
});

test("owner login rejects external, nested, and unrecognized redirects", () => {
  for (const value of ["https://evil.example", "//evil.example", "/crm/../public", "/crm/?next=https://evil.example", null]) {
    assert.equal(ownerReturnPath(value), "/crm/");
  }
});
