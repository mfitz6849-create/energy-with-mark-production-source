import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const functionsRoot = path.join(repositoryRoot, "functions");
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"]);
const resolutionExtensions = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs", ".json"];

async function collectSources(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectSources(fullPath));
    else if (entry.isFile() && sourceExtensions.has(path.extname(entry.name))) files.push(fullPath);
  }
  return files;
}

async function exists(filePath) {
  try { await access(filePath); return true; } catch { return false; }
}

async function resolves(importer, specifier) {
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = [base];
  const extension = path.extname(base);
  if (!extension) {
    candidates.push(...resolutionExtensions.map(item => base + item));
  } else if (extension === ".js") {
    candidates.push(base.slice(0, -3) + ".ts", base.slice(0, -3) + ".tsx");
  } else if (extension === ".jsx") {
    candidates.push(base.slice(0, -4) + ".tsx");
  } else if (extension === ".mjs") {
    candidates.push(base.slice(0, -4) + ".mts");
  } else if (extension === ".cjs") {
    candidates.push(base.slice(0, -4) + ".cts");
  }
  for (const indexExtension of resolutionExtensions) candidates.push(path.join(base, "index" + indexExtension));
  for (const candidate of candidates) if (await exists(candidate)) return true;
  return false;
}

test("Cloudflare Functions relative imports resolve before Pages deployment", async () => {
  const sources = await collectSources(functionsRoot);
  const unresolved = [];
  const pattern = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["'](\.{1,2}\/[^"']+)["']/g;
  for (const file of sources) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(pattern)) {
      if (!await resolves(file, match[1])) unresolved.push(path.relative(repositoryRoot, file) + " -> " + match[1]);
    }
  }
  assert.deepEqual(unresolved, [], "Unresolved relative imports:\n" + unresolved.join("\n"));
});
