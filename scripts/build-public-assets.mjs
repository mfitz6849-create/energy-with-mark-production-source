import {readFileSync,lstatSync,mkdirSync,copyFileSync,existsSync,mkdtempSync,renameSync,rmSync} from "node:fs";
import {resolve,dirname,relative,sep,isAbsolute} from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const roots=new Set(["about","assets","bill-upload","calculator","crm","energy-check","free-assessment","how-it-works","learn","preview-status","privacy","progress"]);
const rootFiles=/^(?:404\.html|index\.html|ATTRIBUTION\.md|_redirects|robots\.txt|sitemap\.xml|[a-f0-9]{32}\.txt|[a-z0-9-]+\.(?:css|js))$/;
const exactTemplates=Object.freeze({"calculator/interval-data-template.csv":"5c045da00a95d504e7f0303916d2e72b5bf35bdaadc8a500e3a29acfd575c5df","crm/acquisition/research-template.csv":"d984cd0f30098bc23a81580c6ed7db2998469ca1a8c452114bc74c15ba855240"});
const forbidden=/(?:^|\/)(?:\.git(?:hub)?|\.wrangler|node_modules|functions|workers|migrations|docs|scripts|test|private-audit)(?:\/|$)|(?:^|\/)\.env(?:\.|$)|(?:^|\/)\.dev\.vars(?:\.|$)|\.(?:pem|key|sqlite|db|zip|csv|xlsx|docx|log|bak)$/i;
export function validatePublicPath(p){
 if(typeof p!=="string"||!p||p.length>250||p.includes("\\")||isAbsolute(p)||p.split("/").some(x=>!x||x==="."||x===".."||x.startsWith("."))||(forbidden.test(p)&&!Object.hasOwn(exactTemplates,p)))throw Error("Unsafe static asset path");
 if(p.includes("/")?!roots.has(p.split("/")[0]):!rootFiles.test(p))throw Error("Static asset is outside permitted web roots");
 return p;
}
export function buildPublicAssets(source,output,manifest){
 if(manifest?.schema!=="ewm-public-assets-v1"||!Array.isArray(manifest.files)||manifest.files.length<1||manifest.files.length>2000)throw Error("Invalid reviewed asset inventory");
 const paths=manifest.files.map(validatePublicPath);
 if(new Set(paths).size!==paths.length)throw Error("Duplicate asset paths");
 if(!["index.html","_redirects","robots.txt","sitemap.xml"].every(p=>paths.includes(p)))throw Error("Required public assets missing");
 const from=resolve(source),to=resolve(output);
 if(dirname(to)!==from||!to.endsWith(sep+"dist-ewm-public"))throw Error("Output must be dedicated project directory");
 if(existsSync(to))throw Error("Existing output directory: remove the generated output explicitly before rebuilding");
 const input=paths.map(p=>{
  let at=from;
  for(const part of p.split("/")){at=resolve(at,part);const st=lstatSync(at);if(st.isSymbolicLink())throw Error("Symbolic link refused");}
  if(!lstatSync(at).isFile()||relative(from,at).startsWith(".."))throw Error("Non-file asset refused");
  if(Object.hasOwn(exactTemplates,p)&&createHash('sha256').update(readFileSync(at)).digest('hex')!==exactTemplates[p])throw Error('Reviewed CSV template content changed');
  return [p,at];
 });
 const temp=mkdtempSync(resolve(from,".ewm-static-build-"));
 try{
  for(const [p,at] of input){const dest=resolve(temp,p);mkdirSync(dirname(dest),{recursive:true});copyFileSync(at,dest);}
  renameSync(temp,to);
 }catch(error){rmSync(temp,{recursive:true,force:true});throw error;}
 return paths.length;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const manifest=JSON.parse(readFileSync(resolve(root,"scripts/public-assets.allowlist.json"),"utf8"));
 const count=buildPublicAssets(root,resolve(root,"dist-ewm-public"),manifest);
 console.log("Built "+count+" explicitly reviewed static assets; no internal directories included.");
}
