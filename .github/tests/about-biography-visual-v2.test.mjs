import test from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";
const read=async p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
test("approved biography uses exactly seven genuine static photos in correct chapters",async()=>{
 const [about,css,home,docs]=await Promise.all(["about/index.html","about-gallery-v2.css","index.html","docs/approved-biography-photos.md"].map(read));
 const assets=[["about-baking-at-the-oven.webp",640,800],["about-freshly-baked-bread.webp",640,815],["about-wood-fired-oven.webp",1400,1867],["about-speedway-blue-96.webp",604,453],["about-speedway-action-68.webp",1500,1075],["about-speedway-white-68.webp",1500,973],["about-speedway-yellow-96.webp",1500,1146]];
 assert.equal((about.match(/<figure class="ewm-bio-real-photo/g)||[]).length,7);
 assert.ok(about.includes('class="ewm-bio-real-gallery ewm-bio-real-gallery-baking"'));
 assert.ok(about.includes('class="ewm-bio-real-gallery ewm-bio-real-gallery-racing"'));
 assert.ok(!about.includes('src="/about-photo-v1.js'),'Old fragile HEAD-script should not load');
 for(const [name,width,height] of assets){
  const tag='<img src="/assets/bio/'+name+'"';
  assert.equal(about.split(tag).length-1,1,"Photo missing or repeated: "+name);
  assert.ok(about.includes('width="'+width+'" height="'+height+'" loading="lazy" decoding="async"'),"Source dimensions missing: "+name);
  const bytes=await readFile(new URL("../../assets/bio/"+name,import.meta.url));
  assert.ok(bytes.length>1000,"Empty photo: "+name);
  assert.equal(bytes.toString("ascii",0,4),"RIFF");
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
 }
 assert.ok(about.indexOf('about-baking-at-the-oven.webp')<about.indexOf('id="bio-business"'));
 assert.ok(about.indexOf('about-speedway-blue-96.webp')>about.indexOf('id="bio-preparation"'));
 assert.ok(about.includes('The blue #96 sprintcar I built from a bare chassis and went on to race.'));
 for(const q of ["Learning to do a job properly","Learning the realities of business","How I ended up working in solar","What speedway taught me","Finding the right solution, not just a solution","Why I started Energy With Mark"])assert.ok(about.includes(q));
 assert.ok(about.includes('href="/about-gallery-v2.css?v=20261031-1"'));
 assert.ok(about.includes('"@type":"Person"'));
 assert.ok(css.includes("@media(max-width:620px)"));
 assert.ok(home.includes('href="/about/"'));
 assert.ok((await read("free-assessment/index.html")).includes('id="enquiry-form"'));
 assert.ok(about.includes('href="/energy-check/"')&&about.includes('href="/free-assessment/?request=assessment#enquire"'));
 assert.ok(about.includes('partner pays Energy With Mark a commission'));
 assert.ok(docs.includes("c3fee3ba076b3b87d902bcec6a63c7b648004763"));
});
