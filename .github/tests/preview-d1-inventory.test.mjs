import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {localPreviewInventory,validatePreviewMigrationInventory,preparePreviewMigrationDirectory,PREVIEW_ID,PRODUCTION_ID,PREVIEW_DIRECTORY} from "../scripts/validate-preview-d1.mjs";
const repo=fileURLToPath(new URL("../..",import.meta.url));
const cfg={d1_databases:[{binding:"DB",database_name:"ewm-business-crm-preview",database_id:PREVIEW_ID,migrations_dir:PREVIEW_DIRECTORY}]};
test("candidate includes 26 reviewed migrations in a unique safe order",()=>{
 const actual=localPreviewInventory();assert.equal(actual.migrations.length,26);assert.equal(actual.source_files_verified,37);
 assert.equal(actual.migrations[21],"0022_anonymous_analytics_aggregate.sql");
 assert.equal(actual.migrations[25],"0026_owner_unavailability_blocks.sql");
 assert.equal(actual.database_id,PREVIEW_ID);assert.equal(actual.sql_execution_authorized,false);
});
test("Preview validation refuses Production and an altered migration inventory",()=>{
 const names=localPreviewInventory().migrations;
 assert.doesNotThrow(()=>validatePreviewMigrationInventory(cfg,names));
 for(const override of [{database_id:PRODUCTION_ID},{database_name:"ewm-business-crm"},{migrations_dir:"../../migrations"}])
 assert.throws(()=>validatePreviewMigrationInventory({d1_databases:[{...cfg.d1_databases[0],...override}]},names),/Safety stop/);
 assert.throws(()=>validatePreviewMigrationInventory(cfg,names.slice(0,-1)),/26/);
 assert.throws(()=>validatePreviewMigrationInventory(cfg,[...names.slice(0,-1),"0026_wrong.sql"]),/changed/);
 assert.throws(()=>validatePreviewMigrationInventory(cfg,[...names.slice(0,1),"0002_wrong.sql",...names.slice(2)]),/changed/);
});
test("Preview materialises only pinned original 26 files and rejects any tampered source or staged file",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"ewm-preview-test-"));
 try{
 fs.cpSync(path.join(repo,"migrations"),path.join(root,"migrations"),{recursive:true});
 const worker=path.join(root,"workers/energy-with-mark-follow-up");fs.mkdirSync(worker,{recursive:true});
 fs.writeFileSync(path.join(worker,"wrangler.preview-migrations.jsonc"),JSON.stringify(cfg));
 const target=path.join(worker,PREVIEW_DIRECTORY);
 assert.equal(localPreviewInventory(root).staged_files,0);
 assert.equal(preparePreviewMigrationDirectory(root).staged_files,26);
 assert.equal(fs.readdirSync(target).length,26);
 assert.ok(!fs.existsSync(path.join(target,"0027_lark_mail_review_decisions.sql")));
 assert.equal(preparePreviewMigrationDirectory(root).staged_files,26);
 fs.writeFileSync(path.join(target,"0027_unapproved.sql"),"SELECT 1;");
 assert.throws(()=>preparePreviewMigrationDirectory(root),/inventory changed/);
 fs.unlinkSync(path.join(target,"0027_unapproved.sql"));
 fs.appendFileSync(path.join(root,"migrations/0037_d1_daily_row_read_hotpath_indexes.sql"),"\n-- altered");
 assert.throws(()=>localPreviewInventory(root),/content changed/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
