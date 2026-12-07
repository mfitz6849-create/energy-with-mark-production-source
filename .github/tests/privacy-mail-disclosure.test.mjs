import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const privacy = await readFile(new URL("../../privacy/index.html", import.meta.url), "utf8");

test("privacy notice accurately describes current Lark mail processing and safeguards", () => {
  for (const phrase of [
    "Lark Mail account",
    "every 15 minutes",
    "one customer and enquiry",
    "up to 20 recent Inbox or Sent messages",
    "messages sent to several people are skipped",
    "Attachments are not copied into the system on their own",
    "After Mark approves an assessment email and report",
    "whether contact is blocked",
    "weekdays in Melbourne business hours",
    "scheduled assessment follow-up makes a draft for Mark to review",
    "It is not sent automatically",
    "Lark access tokens are encrypted before they are saved",
    "Lark may handle some data outside Australia",
  ]) assert.ok(privacy.includes(phrase), "missing privacy disclosure: " + phrase);
  assert.doesNotMatch(privacy, /If enabled, the scheduled assessment follow-up may send one service email/i);
});
test("privacy makes distinct drafts and consent clear without claiming automatic follow-up sending",()=>{
 assert.match(privacy,/scheduled assessment follow-up makes a draft for Mark to review\. It is not sent automatically/i);
 assert.match(privacy,/Other follow-up work also makes drafts only/);
 assert.match(privacy,/Marketing is a separate choice/);
});
