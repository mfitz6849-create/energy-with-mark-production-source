import test from "node:test";
import assert from "node:assert/strict";
import { matchesAcceptedAcquisitionSentMessage } from "../src/acquisition-sent-evidence.js";

const message = { message_id: "lark-message-1", subject: "Game On funding – Round 2" };
const delivery = {
  provider_message_id: "lark-message-1",
  expected_subject: "Game On funding – Round 2",
  contact_email: "Club@example.org",
};

test("exact accepted acquisition send can be indexed from Lark Sent", () => {
  assert.equal(matchesAcceptedAcquisitionSentMessage(message, delivery, ["club@example.org"]), true);
});

test("provider ID, subject and one recipient must all agree", () => {
  assert.equal(matchesAcceptedAcquisitionSentMessage(message, { ...delivery, provider_message_id: "other" }, ["club@example.org"]), false);
  assert.equal(matchesAcceptedAcquisitionSentMessage(message, { ...delivery, expected_subject: "Different" }, ["club@example.org"]), false);
  assert.equal(matchesAcceptedAcquisitionSentMessage(message, delivery, ["other@example.org"]), false);
  assert.equal(matchesAcceptedAcquisitionSentMessage(message, delivery, ["club@example.org", "other@example.org"]), false);
});

test("missing or ambiguous evidence is held out of acquisition matching", () => {
  assert.equal(matchesAcceptedAcquisitionSentMessage(message, null, ["club@example.org"]), false);
  assert.equal(matchesAcceptedAcquisitionSentMessage(message, { ...delivery, contact_email: "" }, ["club@example.org"]), false);
});
