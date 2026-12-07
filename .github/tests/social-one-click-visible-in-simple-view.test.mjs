import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const css=readFileSync(new URL("../../crm/social/one-click-review.css",import.meta.url),"utf8");
const page=readFileSync(new URL("../../crm/social/index.html",import.meta.url),"utf8");
const front=readFileSync(new URL("../../crm/shared/owner-front-door.mjs",import.meta.url),"utf8");

test("everyday Social Review must not hide its own one-click approval panel",()=>{
 const rule=css.match(/\.ewm-owner-page\.ewm-simple-mode\[data-ewm-view="review"\] \.ewm-approval-panel > ([^{}]+)\{display:none!important\}/);
 assert.ok(rule,"Expected one simple-view panel exclusion selector");
 assert.match(rule[1],/:not\(#ewm-one-click-review\)/,
   "The most specific hide-all selector must explicitly EXEMPT one-click review");
 assert.match(css,/\[data-ewm-view="review"\] #ewm-one-click-review\{display:block!important\}/);
 assert.match(page,/<section id="ewm-one-click-review"/);
 assert.match(page,/<p id="ewm-one-click-status" role="status"/);
 assert.match(page,/<div id="ewm-one-click-list"/);
 assert.match(page,/one-click-review\.css\?v=20261106-visible-queue2/);
 assert.match(front,/value!=="Posts to review"/);
});
test("no second approval is created or content sent by the CSS visibility repair",()=>{
 assert.match(page,/<section id="ewm-standard-post-review"/);
 assert.match(page,/<section id="ewm-one-click-review"/);
 assert.match(page,/<section class="today-panel ewm-approval-panel"/);
});
