import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const page=readFileSync(new URL("../../bill-upload/index.html", import.meta.url),"utf8");
const script=readFileSync(new URL("../../bill-upload.js", import.meta.url),"utf8");
test("secure bill upload gives the customer the correct enquiry-reference guidance",()=>{
 assert.match(page,/reference shown when you submitted your enquiry or assessment request/);
 assert.doesNotMatch(page,/reference from your enquiry email/);
 assert.match(page,/bill-upload\.js\?v=20261103-upload-response3/);
});
test("successful bill upload provides a reference-only progress link without exposing customer data",()=>{
 assert.match(script,/body\.reference/);
 assert.match(script,/\^EWM-\[0-9A-F\]\{10\}\$/);
 assert.match(script,/progress\.href = "\/progress\/"/);
 assert.match(script,/handoffPrivateReference\(progress, body\.reference\)/);
 assert.match(script,/result\.append\(document\.createTextNode\(" "\), progress\)/);
 assert.doesNotMatch(script,/progress\.href.*email/);
});

test("large common phone photos can be prepared on device without an external service",()=>{
 assert.match(script,/async function reduceLargeBillPhoto\(file\)/);
 assert.match(script,/createImageBitmap\(file\)/);
 assert.match(script,/canvas\.toBlob\(resolve, "image\/jpeg", quality\)/);
 assert.match(script,/maxBillFileBytes = 1_800_000/);
 assert.match(script,/payload\.delete\("files"\)/);
 assert.match(script,/payload\.append\("files", file, file\.name\)/);
 assert.match(script,/body: payload/);
 assert.match(page,/Large JPEG, PNG and WebP photos can be reduced on this device/);
 assert.match(script,/mark@energywithmark\.com\.au/);
 assert.doesNotMatch(script,/googleapis|cloudinary|imagekit|api\.img/);
});

test("older browser fallback uses local object URL and revokes it after drawing",()=>{
 assert.match(script,/async function openLocalBillPhoto\(file\)/);
 assert.match(script,/URL\.createObjectURL\(file\)/);
 assert.match(script,/URL\.revokeObjectURL\(objectUrl\)/);
 assert.match(script,/photo\.onload = \(\) => resolve\(photo\)/);
 assert.match(script,/photo\.onerror = \(\) => reject/);
 assert.match(script,/context\.drawImage\(decoded\.image/);
 assert.match(script,/context\.fillStyle = "#ffffff"/);
 assert.doesNotMatch(script,/fetch\(.*image|FileReader/);
});

test("unconfirmed upload response never becomes a success message",()=>{
 assert.match(script,/response\.headers\.get\("content-type"\)/);
 assert.match(script,/response\.json\(\)\.catch\(\(\) => null\)/);
 assert.match(script,/if \(!response\.ok\)/);
 assert.match(script,/Number\.isSafeInteger\(body\.received\)/);
 assert.match(script,/The server did not confirm that your bill was saved/);
 assert.match(script,/mark@energywithmark\.com\.au/);
});
