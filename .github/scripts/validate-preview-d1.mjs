import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {APPROVED_FILES,gitBlobHash} from "./validate-production-d1.mjs";
export const PREVIEW_NAME="ewm-business-crm-preview";
export const PREVIEW_ID="8ba3fbec-45bf-4944-be51-ad9df301dd1d";
export const PRODUCTION_ID="ea90fda8-560e-470b-bda5-97aabb56af51";
export const PREVIEW_DIRECTORY=".preview-reviewed-migrations";
const reviewed=APPROVED_FILES.slice(0,26);
const reviewedNames=reviewed.map(x=>x.name);
export function validatePreviewMigrationInventory(config,files){
 const db=config?.d1_databases?.[0];
 if(!Array.isArray(config?.d1_databases)||config.d1_databases.length!==1)throw Error("Exactly one Preview D1 database binding is required.");
 if(db.binding!=="DB"||db.database_name!==PREVIEW_NAME||db.database_id!==PREVIEW_ID||db.migrations_dir!==PREVIEW_DIRECTORY)throw Error("Safety stop: approved Preview database identity or isolated directory mismatch.");
 if(!Array.isArray(files)||files.length!==26)throw Error("Expected exactly 26 approved D1 migrations.");
 if(files.some((name,i)=>name!==reviewedNames[i]))throw Error("Approved migration set changed.");
 return {database_name:PREVIEW_NAME,database_id:PREVIEW_ID,migrations:[...files],sql_execution_authorized:false,remote_db_checked:false};
}
function exactFiles(directory,expected,onlySql=false){
 const stat=fs.lstatSync(directory);
 if(!stat.isDirectory()||stat.isSymbolicLink())throw Error("Unsafe migration directory.");
 const selected=fs.readdirSync(directory,{withFileTypes:true}).filter(x=>!onlySql||x.name.endsWith(".sql"));
 const names=selected.map(x=>x.name).sort();
 if(names.length!==expected.length||names.some((n,i)=>n!==expected[i].name)||selected.some(x=>!x.isFile()||x.isSymbolicLink()))throw Error("Reviewed migration directory inventory changed.");
 const buffers=new Map();
 for(const {name,blob} of expected){
  const bytes=fs.readFileSync(path.join(directory,name));
  if(gitBlobHash(bytes)!==blob)throw Error("Reviewed SQL content changed: "+name);
  buffers.set(name,bytes);
 }
 return buffers;
}
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
function locations(root){
 const worker=path.join(root,"workers/energy-with-mark-follow-up");
 const config=JSON.parse(fs.readFileSync(path.join(worker,"wrangler.preview-migrations.jsonc"),"utf8"));
 return {inventory:validatePreviewMigrationInventory(config,reviewedNames),source:path.join(root,"migrations"),target:path.join(worker,PREVIEW_DIRECTORY)};
}
export function localPreviewInventory(root=repoRoot){
 const {inventory,source,target}=locations(root);
 exactFiles(source,APPROVED_FILES,true);
 if(fs.existsSync(target))exactFiles(target,reviewed);
 return {...inventory,source_files_verified:APPROVED_FILES.length,staged_files:fs.existsSync(target)?26:0};
}
export function preparePreviewMigrationDirectory(root=repoRoot){
 const {source,target}=locations(root);
 const bytes=exactFiles(source,APPROVED_FILES,true);
 if(fs.existsSync(target)){exactFiles(target,reviewed);return localPreviewInventory(root);}
 const temp=fs.mkdtempSync(path.join(path.dirname(target),".preview-migration-build-"));
 try{
  for(const {name} of reviewed)fs.writeFileSync(path.join(temp,name),bytes.get(name),{flag:"wx"});
  exactFiles(temp,reviewed);
  if(fs.existsSync(target))throw Error("Preview directory appeared concurrently.");
  fs.renameSync(temp,target);
 }finally{if(fs.existsSync(temp))fs.rmSync(temp,{recursive:true,force:true});}
 return localPreviewInventory(root);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.slice(2).some(x=>x!=="--prepare"))throw Error("Unknown option.");
 console.log(JSON.stringify(process.argv.includes("--prepare")?preparePreviewMigrationDirectory():localPreviewInventory(),null,2));
 console.log("Local verification only. No database changes were performed.");
}
