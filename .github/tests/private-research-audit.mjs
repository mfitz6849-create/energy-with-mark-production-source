
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {WHY_PROPOSALS,RUN108,V5_ARCHIVE,RESEARCH_SNAPSHOT} from "../../functions/private-research-archives.mjs";
const root=process.env.EWM_PRIVATE_RESEARCH_DIR;
export const privateAuditEnabled=Boolean(root);
if(process.env.EWM_REQUIRE_PRIVATE_RESEARCH==="1"&&!root)throw Error("Private research audit required but no protected source directory configured");
const specs={
 "functions/data/acquisition-why-proposals.json":WHY_PROPOSALS,
 "functions/data/national-run108-reviewed.json":RUN108,
 "functions/v5-historical-research.json":V5_ARCHIVE,
 "functions/national-research-snapshot.json":RESEARCH_SNAPSHOT
};
export function readPrivateResearch(file){
 if(!root)return null;
 const spec=specs[file];if(!spec)throw Error("Unknown private research source");
 const b=readFileSync(resolve(root,file));
 if(b.length!==spec.bytes||createHash("sha256").update(b).digest("hex")!==spec.sha256)throw Error("Protected research archive hash mismatch");
 return b.toString("utf8");
}
export function privateDataTest(test,name,fn){return test(name,{skip:!privateAuditEnabled?"Private archive audit only; not certified by public CI":false},fn);}
