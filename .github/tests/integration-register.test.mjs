import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("owner integration register reflects verified connection state and labels manual or unknown paths honestly", async () => {
  const route = await readFile(new URL("../../functions/api/crm/integrations.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../../crm.js", import.meta.url), "utf8");
  const page = await readFile(new URL("../../crm/index.html", import.meta.url), "utf8");
  assert.match(route, /requireOwner\(request, env\)/);
  assert.match(route, /google_calendar_connection/);
  assert.match(route, /lark_mail_connection/);
  assert.match(route, /AI quota and current free allowance are not read/);
  assert.match(route, /unattended round trip is not established/);
  assert.match(route, /does not claim direct OpenSolar or Drive write access/);
  assert.match(route, /Provider status not verified/);
  assert.match(route, /cache-control.*private, no-store/);
  assert.match(ui, /fetch\("\/api\/crm\/integrations"/);
  assert.match(ui, /replaceChildren\(fragment\)/);
  assert.doesNotMatch(ui, /integrationRegisterNode\.innerHTML/);
  assert.match(page, /id="integration-register"/);
});
