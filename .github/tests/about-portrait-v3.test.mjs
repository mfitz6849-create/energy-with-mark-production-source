import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=async p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
test("About Mark has a high-resolution, naturally framed real portrait and correct yellow #96 caption",async()=>{
 const [about,css,home]=await Promise.all(["about/index.html","about-portrait-v3.css","index.html"].map(read));
 assert.ok(about.includes('src="/assets/brand/mark-front.webp" alt="Mark Fitzpatrick'));
 assert.ok(about.includes('width="750" height="938"'));
 assert.ok(about.includes('href="/about-portrait-v3.css?v=20261031-1"'));
 assert.ok(about.includes("The yellow #96 is the car I started my racing career in — and it's still running 25 years later."));
 assert.ok(!about.includes("The yellow #96 is another car I still drive."));
 const pic=await readFile(new URL("../../assets/brand/mark-front.webp",import.meta.url));
 assert.equal(pic.toString("ascii",0,4),"RIFF");
 assert.equal(pic.toString("ascii",8,12),"WEBP");
 assert.ok(pic.length>50000);
 assert.ok(css.includes("object-fit:contain")&&css.includes("object-position:center bottom"));
 assert.ok(css.includes("@media(max-width:560px)"));
 assert.ok((await read("free-assessment/index.html")).includes('id="enquiry-form"'));
});
