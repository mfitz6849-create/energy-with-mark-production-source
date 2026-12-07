import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const pages=["index.html","free-assessment/index.html","how-it-works/index.html","calculator/index.html","privacy/index.html","bill-upload/index.html","progress/index.html"];
const knownDestinations=new Map([
  ["Facebook","https://www.facebook.com/1205946702606091"],
  ["Instagram","https://www.instagram.com/mark.fitzpatrick2026/"],
  ["TikTok","https://www.tiktok.com/@markfitzpatrickenergy"],
  ["YouTube","https://www.youtube.com/channel/UCEhh2kBVexuoOyZ6FM7cJgQ"],
  ["LinkedIn","https://www.linkedin.com/in/mark-fitzpatrick-b9378017b/"],
]);
test("each customer-facing page has the same connected or owner-confirmed social profile destinations",async()=>{
  for(const page of pages){
    const content=await readFile(new URL("../../"+page,import.meta.url),"utf8");
    const footer=content.match(/<footer(?:\s[^>]*)?>[\s\S]*?<\/footer>/)?.[0];
    assert.ok(footer,"Missing footer on "+page);
    assert.match(footer,/<nav class="footer-social" aria-label="Follow Energy With Mark on social media">/);
    const nav=footer.match(/<nav class="footer-social"[\s\S]*?<\/nav>/)?.[0];
    assert.ok(nav,"Missing social navigation on "+page);
    const links=[...nav.matchAll(/<a\s+href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
    assert.equal(links.length,knownDestinations.size,"Unexpected social link count in "+page);
    for(const [name,url] of knownDestinations){
      const link=links.find(([,href,label])=>href===url&&label===name);
      assert.ok(link,"Missing "+name+" connected or owner-confirmed URL on "+page);
      assert.match(link[0],/target="_blank"/);
      assert.match(link[0],/rel="noopener noreferrer"/);
      assert.match(link[0],new RegExp('aria-label="[^"]+'+name+'[^"]+opens in a new tab'));
      assert.equal(new URL(url).protocol,"https:");
    }
    assert.match(content,/\/site\.css\?v=20261029-social-footer1/);
  }
});
test("social links wrap and remain keyboard-visible on small screens",async()=>{
  const css=await readFile(new URL("../../site.css",import.meta.url),"utf8");
  assert.match(css,/footer \.footer-social\{[^}]*flex-wrap:wrap/);
  assert.match(css,/footer \.footer-social a:focus-visible\{/);
  assert.match(css,/@media\(max-width:760px\)\{footer \.footer-social\{/);
});
