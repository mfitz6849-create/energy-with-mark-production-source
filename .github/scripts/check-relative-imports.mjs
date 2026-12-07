import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ignoredDirectories = new Set([".git", "node_modules", ".wrangler", "dist", "build"]);
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"]);
const importPattern = /\b(?:import|export)\s+(?:[^"'();]*?\s+from\s+)?["']([^"']+)["']/g;
const dynamicImportPattern = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
const resolutionExtensions = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(fullPath));
    else if (sourceExtensions.has(path.extname(entry.name))) files.push(fullPath);
  }
  return files;
}

async function moduleExists(target) {
  const ext = path.extname(target);
  const candidates = [target];
  if (!ext) {
    for (const candidateExt of resolutionExtensions) candidates.push(target + candidateExt);
  } else if (ext === ".js" || ext === ".jsx") {
    candidates.push(target.slice(0, -ext.length) + ".ts", target.slice(0, -ext.length) + ".tsx");
  }
  for (const candidateExt of resolutionExtensions) candidates.push(path.join(target, "index" + candidateExt));
  for (const candidate of candidates) {
    try { await stat(candidate); return true; } catch {}
  }
  return false;
}

const failures = [];
for (const file of await walk(repositoryRoot)) {
  const source = await readFile(file, "utf8");
  const specifiers = new Set();
  for (const pattern of [importPattern, dynamicImportPattern]) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) specifiers.add(match[1]);
  }
  for (const specifier of specifiers) {
    if (!specifier.startsWith(".")) continue;
    const target = path.resolve(path.dirname(file), specifier.split(/[?#]/, 1)[0]);
    if (!await moduleExists(target)) failures.push(`${path.relative(repositoryRoot, file)} -> ${specifier}`);
  }
}

if (failures.length) {
  console.error("Unresolved relative imports:");
  for (const failure of failures) console.error(`  ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Relative import check passed.");
}
