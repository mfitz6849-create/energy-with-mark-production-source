import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {buildPublicAssets,validatePublicPath} from "../../scripts/build-public-assets.mjs";
const required=["index.html","_redirects","robots.txt","sitemap.xml"];
function fixture(fn){const root=mkdtempSync(join(tmpdir(),"ewm-assets-"));try{for(const p of required)writeFileSync(join(root,p),"fixture");mkdirSync(join(root,"workers"));writeFileSync(join(root,"workers","private.js"),"private");fn(root)}finally{rmSync(root,{recursive:true,force:true})}}
const manifest=files=>({schema:"ewm-public-assets-v1",files});
test("Static allowlist rejects private roots and traversal",()=>{
 for(const path of ["workers/private.js","functions/data.json",".github/x","docs/x","crm/../workers/x","assets/.env","assets/private.zip","/index.html","assets\\\\private.js","scripts/run.mjs"])assert.throws(()=>validatePublicPath(path),/Unsafe|outside/);
 assert.equal(validatePublicPath("learn/index.html"),"learn/index.html");
});
test("Build copies only explicitly reviewed assets, not private siblings",()=>fixture(root=>{
 const out=join(root,"dist-ewm-public");
 assert.equal(buildPublicAssets(root,out,manifest(required)),4);
 assert.equal(readFileSync(join(out,"index.html"),"utf8"),"fixture");
 assert.equal(existsSync(join(out,"workers")),false);
 assert.throws(()=>buildPublicAssets(root,out,manifest(required)),/Existing output/);
}));
test("Missing, duplicated and prohibited asset entries fail before output exists",()=>fixture(root=>{
 const out=join(root,"dist-ewm-public");
 for(const files of [[...required,"missing.css"],[...required,"index.html"],[...required,"workers/private.js"],["index.html"]]){
  assert.throws(()=>buildPublicAssets(root,out,manifest(files)));
  assert.equal(existsSync(out),false);
 }
}));

test("CSV exceptions are exact, content-pinned templates, not general exports",()=>fixture(root=>{
 const p="calculator/interval-data-template.csv";mkdirSync(join(root,"calculator"));writeFileSync(join(root,p),"unexpected private export");assert.equal(validatePublicPath(p),p);assert.throws(()=>buildPublicAssets(root,join(root,"dist-ewm-public"),manifest([...required,p])),/template content changed/);assert.throws(()=>validatePublicPath("calculator/another.csv"));
}));
