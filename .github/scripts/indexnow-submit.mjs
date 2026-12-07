import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const [before, after] = process.argv.slice(2);
if (!before || !after || /^0+$/.test(before)) {
  throw new Error("A valid production push range is required; refusing a full-site submission.");
}
const changed = execFileSync("git", ["diff", "--name-only", `${before}..${after}`, "--", "*.html"], { encoding: "utf8" })
  .split(/\r?\n/).filter(Boolean);
const xml = await readFile(resolve("sitemap.xml"), "utf8");
const sitemap = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
const key = (await readFile(resolve("a69b57653c574e5d9ae6a9d55e07e98c.txt"), "utf8")).trim();
if (!/^[a-f0-9]{32}$/i.test(key)) throw new Error("IndexNow key file is missing or malformed.");
const eligible = [];
for (const path of changed) {
  if (!/^(index\.html|learn\/.+\/index\.html)$/.test(path)) continue;
  const route = path === "index.html" ? "/" : `/${path.replace(/index\.html$/, "")}`;
  const url = new URL(route, "https://energywithmark.com.au").href;
  if (!sitemap.has(url) || /\/(crm|progress|api|bill-upload)\//.test(route)) continue;
  const html = await readFile(resolve(path), "utf8");
  if (/name="robots" content="noindex/i.test(html)) continue;
  const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (canonical !== url || !/<h1\b/.test(html)) continue;
  eligible.push({ url, path });
}
if (!eligible.length) {
  console.log("IndexNow: no changed public sitemap pages; no request sent.");
  process.exit(0);
}
const deadline = Date.now() + 5 * 60 * 1000;
for (const item of eligible) {
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(item.url, { signal: AbortSignal.timeout(15000) });
      const body = await response.text();
      const canonical = body.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
      if (response.status === 200 && canonical === item.url && /<h1\b/.test(body)) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 10000));
  }
  if (!ready) throw new Error(`Production page did not verify within five minutes: ${item.url}`);
}
const payload = {
  host: "energywithmark.com.au",
  key,
  keyLocation: `https://energywithmark.com.au/${key}.txt`,
  urlList: eligible.map((item) => item.url),
};
const response = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify(payload),
  signal: AbortSignal.timeout(20000),
});
const receipt = await response.text();
if (![200, 202].includes(response.status)) {
  throw new Error(`IndexNow rejected submission with HTTP ${response.status}: ${receipt.slice(0, 300)}`);
}
console.log(`IndexNow accepted HTTP ${response.status} for ${eligible.length} changed public sitemap URLs.`);
for (const item of eligible) console.log(item.url);
