import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {PRIVATE_STUDIO_CATALOGUES,validPrivateStudioCatalogues} from "../../functions/private-studio-catalogues.mjs";
const path=process.env.EWM_PRIVATE_STUDIO_CATALOGUES_FILE;
if(process.env.EWM_REQUIRE_PRIVATE_STUDIO==="1"&&!path)throw Error("Private studio audit requires protected catalogue archive");
export const privateStudioCatalogues=path?(()=>{const b=readFileSync(path);if(b.length!==PRIVATE_STUDIO_CATALOGUES.bytes||createHash("sha256").update(b).digest("hex")!==PRIVATE_STUDIO_CATALOGUES.sha256)throw Error("Private studio catalogue hash mismatch");const x=JSON.parse(b);if(x.schema!==PRIVATE_STUDIO_CATALOGUES.schema||!validPrivateStudioCatalogues(x))throw Error("Invalid private catalogue archive");for(const c of Object.values(x.catalogues)){const bytes=Buffer.from(c.source_bytes_base64,"base64");if(createHash("sha256").update(bytes).digest("hex")!==c.source_sha256)throw Error("Original module source hash mismatch");}return x.catalogues;})():null;
export function privateStudioTest(test,name,fn){return test(name,{skip:!privateStudioCatalogues?"Private catalogue audit only; not certified by public CI":false},fn);}
export function originalStudioSource(name){const v=privateStudioCatalogues?.[name];if(!v)throw Error("Private source unavailable");return Buffer.from(v.source_bytes_base64,"base64").toString("utf8");}

export function privateStudioBucket(){return {async get(key){if(!path||key!==PRIVATE_STUDIO_CATALOGUES.key)return null;const b=readFileSync(path);return {size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};}};}
