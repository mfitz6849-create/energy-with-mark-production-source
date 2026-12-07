import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { AUTHORIZED_LARK_MAILBOX, verifyLarkMailboxIdentity } from "../../functions/lark-mailbox-identity.mjs";

test("accepts only the verified Energy With Mark Lark mailbox", async () => {
  let requested = "";
  const result = await verifyLarkMailboxIdentity("synthetic-access-token", async (url, init) => {
    requested = String(url);
    assert.equal(init.headers.authorization, "Bearer synthetic-access-token");
    return Response.json({ code: 0, data: { primary_email_address: "MARK@ENERGYWITHMARK.COM.AU" } });
  });
  assert.equal(result, AUTHORIZED_LARK_MAILBOX);
  assert.equal(requested, "https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/profile");
});

test("rejects any other Lark primary mailbox without exposing provider details", async () => {
  await assert.rejects(
    verifyLarkMailboxIdentity("synthetic-access-token", async () =>
      Response.json({ code: 0, data: { primary_email_address: "another@example.invalid" } })),
    { message: "lark_mailbox_identity_mismatch" },
  );
});

test("reports a redacted HTTP status and numeric Lark provider code", async () => {
  await assert.rejects(
    verifyLarkMailboxIdentity("synthetic-access-token", async () =>
      Response.json({ code: 20064, msg: "private detail must not escape" }, { status: 400 })),
    error => {
      assert.equal(error.message, "lark_mailbox_profile_http_400_20064");
      assert.equal(error.message.includes("private detail"), false);
      return true;
    },
  );
});

test("identifies an HTML response without exposing its body", async () => {
  await assert.rejects(
    verifyLarkMailboxIdentity("synthetic-access-token", async () =>
      new Response("<html>private gateway detail</html>", { status: 200, headers: { "content-type": "text/html" } })),
    error => {
      assert.equal(error.message, "lark_mailbox_profile_non_json_http_200");
      assert.equal(error.message.includes("private gateway detail"), false);
      return true;
    },
  );
});

test("identifies a missing verified primary email", async () => {
  await assert.rejects(
    verifyLarkMailboxIdentity("synthetic-access-token", async () => Response.json({ code: 0, data: {} })),
    { message: "lark_mailbox_profile_email_missing" },
  );
});

test("does not copy provider or network exception text into diagnostics", async () => {
  await assert.rejects(
    verifyLarkMailboxIdentity("synthetic-access-token", async () => { throw new Error("secret response detail"); }),
    error => {
      assert.equal(error.message, "lark_mailbox_profile_network_error");
      assert.equal(error.message.includes("secret response detail"), false);
      return true;
    },
  );
});

test("requests every scope needed for mailbox identity verification and preserves existing mail scopes", async () => {
  const connectSource = await readFile(new URL("../../functions/api/crm/communications/connect.ts", import.meta.url), "utf8");
  const scopesBlock = connectSource.match(/const SCOPES = \[([\s\S]*?)\]\.join\(" "\);/);
  assert.ok(scopesBlock, "connect.ts must declare the OAuth scope list");

  const requestedScopes = new Set([...scopesBlock[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]));
  const requiredScopes = [
    "offline_access",
    "mail:user_mailbox.event.mail_address:read",
    "mail:user_mailbox.folder:read",
    "mail:user_mailbox.message.address:read",
    "mail:user_mailbox.message.body:read",
    "mail:user_mailbox.message.subject:read",
    "mail:user_mailbox.message:modify",
    "mail:user_mailbox.message:readonly",
    "mail:user_mailbox.message:send",
    "mail:user_mailbox:readonly",
  ];

  for (const scope of requiredScopes) {
    assert.ok(requestedScopes.has(scope), "authorization must request " + scope);
  }
});
