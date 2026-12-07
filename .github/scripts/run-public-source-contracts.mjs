// Public CI only. Never use private evidence or cloud credentials in a hosted runner.
import {readdirSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
const root=resolve(fileURLToPath(new URL("../..",import.meta.url)));
const testDir=resolve(root,".github/tests");
const special="detailed-estimate-existing-pv.test.mjs";
const all=readdirSync(testDir).filter(x=>x.endsWith(".test.mjs")).sort();
if(!all.includes(special)||all.length<50)throw Error("Public source test inventory unavailable");
const env={...process.env};
for(const key of Object.keys(env)){
 if(/^(?:EWM_PRIVATE_|EWM_REQUIRE_PRIVATE_|CLOUDFLARE_|CF_API_|AWS_|GITHUB_TOKEN$|GH_TOKEN$|OPENAI_API_KEY$)/i.test(key))delete env[key];
}
env.WRANGLER_SEND_METRICS="false";
const ordinary=all.filter(x=>x!==special),groups=[];
for(let i=0;i<ordinary.length;i+=25)groups.push(["Public source contracts "+(i+1)+"?"+Math.min(i+25,ordinary.length),["--experimental-strip-types","--test","--test-reporter=tap",...ordinary.slice(i,i+25).map(x=>".github/tests/"+x)]]);
groups.push(["Existing-PV estimator (required loader)",["--experimental-strip-types","--experimental-loader","./.github/tests/detailed-estimate-loader.mjs","--test","--test-reporter=tap",".github/tests/"+special]]);
console.log("Public source verification only. Private archive-dependent tests are explicitly excluded by their audit gates.");
let failures=0;
for(const [label,args] of groups){
 console.log("\n=== "+label+" ===");
 const result=spawnSync(process.execPath,args,{cwd:root,env,stdio:"inherit"});
 if(result.error||result.status!==0){failures++;console.error(label+" failed");}
}
console.log("Completed "+groups.length+" public test groups; "+failures+" failed.");
if(failures)process.exitCode=1;
