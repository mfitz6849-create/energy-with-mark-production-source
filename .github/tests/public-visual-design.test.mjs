import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const pages=["index.html","free-assessment/index.html","how-it-works/index.html","calculator/index.html","privacy/index.html","bill-upload/index.html","progress/index.html"];
test("public visual system supports home, assessment and other public pages",async()=>{
 const css=await readFile(new URL("../../public-visual-v2.css",import.meta.url),"utf8");
 assert.match(css,/\.ewm-public\{background:#071a2d/);
 assert.match(css,/\.ewm-public #quick-calculator\{padding:29px;background:#f4f8fb/);
 assert.match(css,/\.ewm-public \.enquiry>form\{background:#f3f8fc/);
 assert.match(css,/\.ewm-public \.visual-bill-chart/);
 for(const path of pages){
   const html=await readFile(new URL("../../"+path,import.meta.url),"utf8");
   assert.match(html,/<body class="ewm-public(?: ewm-assessment-page| ewm-process-page)?">/);
   assert.ok(html.includes("public-visual-v2.css?v=20261029-"+((path==="index.html"||path==="free-assessment/index.html"||path==="how-it-works/index.html")?"v10":"v8")));
 }
});
test("real adviser image and accessible sector-specific pictograms route to check",async()=>{
 const html=await readFile(new URL("../../index.html",import.meta.url),"utf8");
 const js=await readFile(new URL("../../site.js",import.meta.url),"utf8");
 for(const sector of ["home","business","farm","community"]){
   assert.match(html,new RegExp('data-quick-property="'+sector+'"'));
 }
 assert.match(html,/visual-audience-grid/);
 const how=await readFile(new URL("../../how-it-works/index.html",import.meta.url),"utf8");
 assert.match(how,/ewm-process-review-grid/);
 assert.match(html,/mark-front\.webp/);
 assert.match(js,/querySelectorAll\("\[data-quick-property\]"\)/);
 assert.match(js,/renderBillComparisonChart\(data\.annual_bill_aud,data\.remaining_bill_range_aud\)/);
 assert.match(js,/midpoint of the modelled remaining-bill range/);
 assert.doesNotMatch(html,/five.star.review|Residential Customer, Victoria|guaranteed saving/i);
});
test("AI-generated gallery is local, labelled illustrative, and has property-specific positions",async()=>{
 const html=await readFile(new URL("../../index.html",import.meta.url),"utf8");
 const css=await readFile(new URL("../../public-visual-v2.css",import.meta.url),"utf8");
 assert.match(html,/AI-generated property scenes are illustrative/);
 assert.match(css,/url\("\/assets\/visuals\/ai-property-gallery-v2\.webp"\)/);
 assert.match(css,/66\.666667% center/);
 const asset=await readFile(new URL("../../assets/visuals/ai-property-gallery-v2.webp",import.meta.url));
 assert.ok(asset.length>1000&&asset.length<100000);
 const spriteWidth=asset.readUInt16LE(26)&0x3fff;
 const spriteHeight=asset.readUInt16LE(28)&0x3fff;
 assert.ok(spriteWidth>=1200&&spriteHeight>=190,"Photo sprite must be clear on standard screens");
 assert.equal(asset.toString("ascii",0,4),"RIFF");
 assert.equal(asset.toString("ascii",8,12),"WEBP");
});

test("clear genuine presenter portrait on the homepage and About page",async()=>{const h=await readFile(new URL("../../index.html",import.meta.url),"utf8");const a=await readFile(new URL("../../about/index.html",import.meta.url),"utf8");assert.ok(h.includes('<figure class="hero-portrait"><img src="/assets/brand/mark-front.webp"'));assert.equal((h.match(/<img\b[^>]*src="\/assets\/brand\/mark-front\.webp"[^>]*>/g)||[]).length,1);assert.match(h,/srcset="\/assets\/brand\/mark-front-360\.webp 360w, \/assets\/brand\/mark-front\.webp 750w"/);assert.ok(!h.includes('mark-angled.webp'));assert.ok(a.includes('src="/assets/brand/mark-front.webp"'));const asset=await readFile(new URL("../../assets/brand/mark-front.webp",import.meta.url));assert.ok(asset.length>1000);assert.equal(asset.toString("ascii",0,4),"RIFF");assert.equal(asset.toString("ascii",8,12),"WEBP");});
test("all secondary customer pages provide relevant visual guidance",async()=>{
 const [calc,privacy,bill,progress,css]=await Promise.all([
 readFile(new URL("../../calculator/index.html",import.meta.url),"utf8"),
 readFile(new URL("../../privacy/index.html",import.meta.url),"utf8"),
 readFile(new URL("../../bill-upload/index.html",import.meta.url),"utf8"),
 readFile(new URL("../../progress/index.html",import.meta.url),"utf8"),
 readFile(new URL("../../public-visual-v2.css",import.meta.url),"utf8")]);
 assert.match(calc,/class="visual-page-trail"/);
 assert.match(privacy,/class="privacy-page"/);
 assert.match(privacy,/class="privacy-quick"/);
 assert.match(bill,/class="visual-help-panel"/);
 assert.match(bill,/mark-angled\.webp/);
 assert.match(progress,/These are the usual steps/);
 assert.match(css,/\.ewm-public \.visual-page-trail/);
});

test("presenter-first banner and plain-language check keep existing calculator and contact routes",async()=>{
 const html=await readFile(new URL("../../index.html",import.meta.url),"utf8");
 const hero=html.match(/<section class="hero hero-premium"[\s\S]*?<\/section>/)?.[0];
 assert.ok(hero);
 assert.ok(hero.indexOf('class="hero-portrait"')<hero.indexOf('class="hero-copy"'));
 assert.match(hero,/I help property owners across Australia understand their energy costs/);
 for(const type of ["home","business","farm","community"])assert.match(html,new RegExp('data-quick-property="'+type+'"'));
 assert.match(hero,/href="\/energy-check\/"/);
 assert.match(hero,/href="\/free-assessment\/\?request=assessment#enquire"/);
 assert.match(html,/class="ewm-process-compact-heading"/);
 const check=await readFile(new URL("../../energy-check/index.html",import.meta.url),"utf8");
 assert.match(check,/<details class="visual-method-details">/);
 assert.match(check,/Your name, bill and other personal details are not sent to PVGIS/);
 assert.doesNotMatch(html,/Start a free first look for any property\. Standard homes can see a broad postcode-based comparison/);
});
test("all public footers show verified ABN, phone, email and existing social profiles",async()=>{
 const pages=["index.html","free-assessment/index.html","how-it-works/index.html","calculator/index.html","privacy/index.html","bill-upload/index.html","progress/index.html"];
 for(const path of pages){
 const html=await readFile(new URL("../../"+path,import.meta.url),"utf8");
 const footer=html.match(/<footer class="ewm-premium-footer"[\s\S]*?<\/footer>/)?.[0];
 assert.ok(footer,"Premium footer missing on "+path);
 assert.match(footer,/ABN 40 893 359 837/);
 assert.match(footer,/href="tel:\+61434151237"/);
 assert.match(footer,/href="mailto:mark@energywithmark\.com\.au"/);
 assert.match(footer,/href="\/privacy\/"/);
 for(const network of ["Facebook","Instagram","TikTok","YouTube","LinkedIn"])assert.ok(footer.includes(">"+network+"</a>"));
 assert.ok(html.includes("public-visual-v2.css?v=20261029-"+((path==="index.html"||path==="free-assessment/index.html"||path==="how-it-works/index.html")?"v10":"v8")));
 }
});

test("homepage has one clear offer and no repetitive panels",async()=>{const html=await readFile(new URL("../../index.html",import.meta.url),"utf8");assert.match(html,/id="quick-check" class="ewm-quick-teaser ewm-process-compact"/);assert.match(html,/id="what-you-get"/);assert.match(html,/Real advice from a real person/);assert.match(html,/href="\/energy-check\/"/);assert.match(html,/href="\/about\/"/);assert.doesNotMatch(html,/class="premium-answers"/);assert.doesNotMatch(html,/class="visual-process"/);});
test("plain-language public pages preserve private data controls",async()=>{
 const [home,calc,privacy,bill,progress]=await Promise.all([
 readFile(new URL("../../index.html",import.meta.url),"utf8"),
 readFile(new URL("../../calculator/index.html",import.meta.url),"utf8"),
 readFile(new URL("../../privacy/index.html",import.meta.url),"utf8"),
 readFile(new URL("../../bill-upload/index.html",import.meta.url),"utf8"),
 readFile(new URL("../../progress/index.html",import.meta.url),"utf8")]);
 assert.match(home,/public-visual-v2\.css\?v=20261029-v10/);
 for(const page of [calc,privacy,bill,progress])assert.match(page,/public-visual-v2\.css\?v=20261029-v8/);
 assert.match(calc,/Explore your power bill in more detail/);
 assert.match(calc,/id="detailed-calculator"/);
 assert.match(calc,/PVGIS/);
 assert.match(privacy,/class="privacy-page"/);
 for(const phrase of ["300 MB","1.8 MB","Lark","ChatGPT","SunSPOT","commission","outside Australia","backup copies"])assert.ok(privacy.includes(phrase),"Missing factual privacy detail: "+phrase);
 assert.match(privacy,/marketing is a separate choice/i);
 assert.match(bill,/id="bill-upload-form"/);
 assert.match(bill,/name="pdf_text_extraction_consent"/);
 assert.match(progress,/id="progress-form"/);
 assert.match(progress,/This does not mean Mark has reviewed/);
});

test("legacy homepage anchors remain and About has a clear route",async()=>{const html=await readFile(new URL("../../index.html",import.meta.url),"utf8");assert.equal((html.match(/id="how"/g)||[]).length,1);assert.equal((html.match(/id="questions"/g)||[]).length,1);assert.match(html,/class="ewm-section-anchor"/);assert.match(html,/href="\/about\/"/);assert.match(html,/id="enquire"/);});
test("free assessment has a low-friction path from homepage to secure bill upload",async()=>{
 const homepage=await readFile(new URL("../../index.html",import.meta.url),"utf8");
 const intake=await readFile(new URL("../../free-assessment/index.html",import.meta.url),"utf8");
 const script=await readFile(new URL("../../site.js",import.meta.url),"utf8");
 const endpoint=await readFile(new URL("../../functions/api/enquiries.ts",import.meta.url),"utf8");
 assert.ok((homepage.match(/href="\/free-assessment\/\?request=assessment#enquire"/g)||[]).length>=2);
 assert.match(intake,/<option>Free personal energy assessment<\/option>/);
 assert.match(intake,/id="assessment-path-note"/);
 assert.match(intake,/You can upload your power bill once you have your enquiry reference/);
 assert.match(script,/continuation\.get\("request"\) === "assessment"/);
 assert.match(script,/interestChoice\.value = "Free personal energy assessment"/);
 assert.match(script,/updateAssessmentChoice\(\)/);
 assert.match(script,/intake\.interest === "Free personal energy assessment"/);
 assert.match(script,/billLink\.href = "\/bill-upload\/"/);
 assert.match(script,/handoffPrivateReference\(billLink, body\.reference\)/);
 assert.match(script,/sessionStorage\.setItem\(privateReferenceHandoffKey, reference\)/);
 assert.doesNotMatch(script,/\.href\s*=\s*["'\x60]\/(?:bill-upload|progress)\/\?reference=/);
 assert.match(endpoint,/"Free personal energy assessment"/);
 assert.match(intake,/name="consent" type="checkbox" value="yes" required/);
});

test("short enquiry expands optional property details safely",async()=>{
 const html=await readFile(new URL("../../free-assessment/index.html",import.meta.url),"utf8");
 const js=await readFile(new URL("../../site.js",import.meta.url),"utf8");
 const css=await readFile(new URL("../../public-visual-v2.css",import.meta.url),"utf8");
 const section=html.slice(html.indexOf('<form id="enquiry-form"'));
 assert.match(section,/<details id="optional-property-details" class="enquiry-more">/);
 assert.match(section,/<summary>Add more property details \(optional\)<\/summary>/);
 for(const name of ["property_sector","property_name","property_address","property_suburb","property_state","postcode"])assert.ok(section.includes('name="'+name+'"'));
 assert.match(section,/id="multi-site-fields"/);
 assert.match(js,/if \(multiple && optionalPropertyDetails\) optionalPropertyDetails.open = true/);
 assert.match(js,/optionalPropertyDetails\?\.contains\(event.target\)/);
 assert.match(js,/source.postcode \|\| source.property_sector/);
 assert.match(css,/\.ewm-public \.enquiry-more/);
 assert.match(section,/name="consent" type="checkbox" value="yes" required/);
});

test("assessment AI disclosure follows assessment request and consent stays explicit",async()=>{
 const assessment=await readFile(new URL("../../free-assessment/index.html",import.meta.url),"utf8");
 const site=await readFile(new URL("../../site.js",import.meta.url),"utf8");
 assert.ok(assessment.includes('id="assessment-ai-choice"'));
 assert.ok(assessment.includes('hidden>For a requested assessment, I may use ChatGPT'));
 assert.ok(assessment.includes('I do not include your name, contact details, address, original bills or messages.'));
 assert.ok(assessment.includes('name="consent" type="checkbox" value="yes" required'));
 assert.ok(assessment.includes('name="marketing_consent" type="checkbox" value="yes"'));
 assert.ok(site.includes('assessmentAiChoice.hidden = !selected'));
});

// HTML regression: each public audience link must close BOTH quoted attributes.
test("property cards have valid link attributes and cannot render oversized fallback SVG",async()=>{
 const page=await readFile(new URL("../../index.html",import.meta.url),"utf8");
 const types=["home","business","farm","community"];
 const tags=[...page.matchAll(/<a class="visual-audience-card"[^>]*>/g)].map(match=>match[0]);
 assert.equal(tags.length,4,"Expected exactly four separate property cards");
 for(const type of types){
  const expected='<a class="visual-audience-card" href="/energy-check/?property='+type+'#quick-check" data-quick-property="'+type+'">';
  assert.ok(tags.includes(expected),"Missing complete, correctly quoted '+type+' link");
 }
 assert.doesNotMatch(page,/data-quick-property="(?:home|business|farm|community)>/);
});
