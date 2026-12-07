import test from "node:test";
import assert from "node:assert/strict";
import { classifyReplyNextAction } from "../src/index.js";

const cases = [
  ["explicit request for more time", "I'm not ready yet; please contact me next month.", "Review customer requested timing"],
  ["call request with a date", "Please call me tomorrow after 3 pm.", "Review customer requested timing"],
  ["phone preference", "I'd prefer a phone call instead.", "Review customer phone request"],
  ["appointment request", "Could we book a call next week?", "Review customer appointment request"],
  ["channel preference", "Please email me instead.", "Review customer contact preference"],
  ["full opt-out wins", "Please call me tomorrow. Also, do not contact me again.", "Review customer contact opt-out"],
  ["quoted old request is ignored", "Thanks.\n\nOn 20 Oct Mark wrote:\n> Please call me tomorrow.", "Review customer reply"],
  ["generic reply remains review", "Thanks, I will have a look.", "Review customer reply"],
];

for (const [name, body, expected] of cases) {
  test(`reply routing marks ${name}`, () => assert.equal(classifyReplyNextAction(body), expected));
}

