import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { legacyBaselineColumns } from "../../../functions/section2-legacy-baseline.mjs";
import { expectedLegacyDDL, expectedLegacyAlterColumns } from "../../../functions/section2-legacy-ddl-audit.mjs";
import { section2BootstrapMigrations } from "../src/section2-schema-bootstrap.js";
import {
  section2LedgerReconciliationPlan, adoptLegacyAndApplySection2Once
} from "../../../functions/section2-ledger-reconciliation.mjs";

const expectedNew = section2BootstrapMigrations.slice(1).flatMap(m => m.objects);
const oldNames = [
  "0001_initial.sql", "0002_anonymous_calculator_events.sql",
  "0003_detailed_calculator_events.sql", "0004_calculator_quality_events.sql",
  "0005_contact_and_marketing_preferences.sql", "0006_customer_progress.sql",
  "0007_bill_documents.sql", "0008_lark_mail_connection.sql", "0009_properties.sql",
  "0010_enquiry_calculator_snapshot.sql", "0011_lark_mail_messages.sql",
  "0012_opportunity_properties.sql", "0013_legacy_business_records.sql",
  "0014_lark_mail_folder_sync_state.sql"
];
const expectedNames = [...oldNames, ...section2BootstrapMigrations.slice(1).map(m => m.name)];

function simulatedDb({badTrigger=false,quickResult="ok",foreignViolations=[],bookmark="sample-recovery-bookmark"}={}) {
  const objects=new Map();
  for(const item of expectedLegacyDDL) {
    let sql=item.sql;
    const added=expectedLegacyAlterColumns.filter(a=>a.table===item.name);
    if(item.type==="table" && added.length) {
      sql=sql.slice(0,-2)+",\n"+added.map(a=>a.sql).join(",\n")+"\n);";
    }
    sql=sql.replace(/\bIF\s+NOT\s+EXISTS\b/gi,"");
    if(badTrigger && item.name==="bill_documents_usage_after_delete") {
      sql=sql.replace(/MAX\(0, used_bytes - OLD\.byte_size\)/,"MAX(0, used_bytes + OLD.byte_size)");
    }
    objects.set(item.name,{type:item.type,sql});
  }
  const applied=new Set();
  let committed=0;
  let customerWrites=0;
  let provenance=null;
  let queries=[];
  const requiredNewColumns={
    proposal_documents:["id","enquiry_id","opensolar_project_id","file_bytes"],
    assessment_reports:["id","enquiry_id","handoff_id","file_bytes","owner_email","status"]
  };
  function prepared(sql,args=[]) {
    return {
      sql,args,
      bind(...values){return prepared(sql,values);},
      async all(){
        queries.push(sql);
        if(sql.startsWith("SELECT name, type, sql FROM sqlite_master")) {
          return {results:args.filter(x=>objects.has(x)).map(name=>({
            name,type:objects.get(name).type,sql:objects.get(name).sql
          }))};
        }
        if(sql.startsWith("SELECT name, type FROM sqlite_master")) {
          return {results:args.filter(x=>objects.has(x)).map(name=>({
            name,type:objects.get(name).type
          }))};
        }
        if(sql.startsWith("SELECT name FROM d1_migrations WHERE")) {
          return {results:args.filter(name=>applied.has(name)).map(name=>({name}))};
        }
        if(sql === "SELECT name FROM d1_migrations ORDER BY id ASC") {
          return {results:[...applied].map(name=>({name}))};
        }
        if(sql.startsWith("PRAGMA table_info(")) {
          const table=sql.slice("PRAGMA table_info(".length,-1);
          const names=legacyBaselineColumns[table] ?? requiredNewColumns[table];
          assert.ok(names,"Unknown table introspection "+table);
          return {results:names.map(name=>({
            name,
            type:table==="lark_mail_folder_sync_state" && name==="backfill_complete" ?
              "INTEGER" : "TEXT",
            pk:table==="lark_mail_folder_sync_state" && name==="folder_id" ? 1:0,
            notnull:table==="lark_mail_folder_sync_state" &&
              ["backfill_complete","updated_at"].includes(name) ? 1:0,
            dflt_value:table==="lark_mail_folder_sync_state" &&
              name==="backfill_complete" ? "0" :
              table==="lark_mail_folder_sync_state" && name==="updated_at" ?
                "CURRENT_TIMESTAMP" : null
          }))};
        }
        if(sql==="PRAGMA quick_check")return {results:[{quick_check:quickResult}]};
        if(sql==="PRAGMA foreign_key_check")return {results:foreignViolations};
        if(sql.startsWith("SELECT name FROM sqlite_master WHERE name='d1_migrations'")) {
          return {results:objects.has("d1_migrations")?[{name:"d1_migrations"}]:[]};
        }
        throw Error("Unexpected read "+sql);
      },
      async first() {
        if(sql.startsWith("SELECT adopted_through, adoption_method FROM ewm_schema_baseline_adoption")) {
          return provenance;
        }
        throw Error("Unexpected first "+sql);
      }
    };
  }
  return {
    get committed(){return committed;},
    get objects(){return objects;},
    get applied(){return applied;},
    get provenance(){return provenance;},
    get customerWrites(){return customerWrites;},
    get queries(){return queries;},
    prepare:prepared,
    withSession(mode){
      assert.equal(mode,"first-primary");
      return {prepare:prepared,getBookmark(){return bookmark;}};
    },
    async batch(statements) {
      assert.equal(committed,0,"Only one migration batch permitted");
      assert.equal(statements.length,33);
      const names=[];
      let adoption=null;
      const newObjects=[];
      let sawLedger=false;
      let sawAdoption=false;
      for(const statement of statements){
        const sql=statement.sql;
        assert.doesNotMatch(sql,/^\s*(?:DELETE|UPDATE|DROP|ALTER)\s/i);
        if(sql.startsWith("CREATE TABLE IF NOT EXISTS \"d1_migrations\"")) {
          sawLedger=true;
          assert.match(sql,/applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL/);
          continue;
        }
        if(sql.startsWith("INSERT INTO d1_migrations (name) VALUES (?)")) {
          names.push(statement.args[0]);continue;
        }
        if(sql.startsWith("CREATE TABLE IF NOT EXISTS ewm_schema_baseline_adoption")) {
          sawAdoption=true;continue;
        }
        if(sql.startsWith("INSERT INTO ewm_schema_baseline_adoption")) {
          adoption={adopted_through:statement.args[0],adoption_method:statement.args[1],
            reference_commit:statement.args[2],recovery_bookmark:statement.args[3]};
          continue;
        }
        if(sql.startsWith("INSERT OR IGNORE INTO"))continue;
        const ddl=/^CREATE\s+(TABLE|INDEX|TRIGGER)\s+IF NOT EXISTS\s+(\w+)/i.exec(sql);
        assert.ok(ddl,"Unexpected D1 statement "+sql);
        newObjects.push({type:ddl[1].toLowerCase(),name:ddl[2],sql});
      }
      assert.equal(sawLedger,true);
      assert.equal(sawAdoption,true);
      assert.deepEqual(names,expectedNames);
      assert.deepEqual(newObjects.map(o=>o.name).sort(),[...expectedNew].sort());
      assert.equal(adoption.adopted_through,oldNames[13]);
      assert.equal(adoption.recovery_bookmark,bookmark);
      assert.match(adoption.adoption_method,/not_proof_of_historical_execution/);
      // Fake D1 batch is applied only after every statement has been validated.
      objects.set("d1_migrations",{type:"table",sql:""});
      objects.set("ewm_schema_baseline_adoption",{type:"table",sql:""});
      for(const object of newObjects)objects.set(object.name,object);
      for(const name of names)applied.add(name);
      provenance=adoption;
      committed++;
    }
  };
}

test("the audited 33-object Production-like database adopts its baseline once and adds 0015-0016 atomically",async()=>{
  const db=simulatedDb();
  const result=await adoptLegacyAndApplySection2Once(db);
  assert.equal(result.state,"section2_schema_ready");
  assert.equal(result.final.ready,true);
  assert.equal(result.adopted_baseline_count,14);
  assert.deepEqual(result.new_migrations,expectedNames.slice(14));
  assert.equal(result.recovery_bookmark,"sample-recovery-bookmark");
  assert.equal(result.historical_execution_proven,false);
  assert.equal(result.customer_messages_sent,false);
  assert.equal(db.committed,1);
  assert.equal(db.customerWrites,0);
  assert.ok(expectedNew.every(name=>db.objects.has(name)));
  assert.equal(db.applied.size,16);
  await assert.rejects(()=>adoptLegacyAndApplySection2Once(db),/section2_baseline_not_eligible/);
  assert.equal(db.committed,1);
});

test("schema integrity, DDL difference, foreign key problems and missing bookmarks fail before any batch",async()=>{
  const cases=[
    {quickResult:"failed"},
    {foreignViolations:[{table:"enquiries",rowid:1,parent:"people",fkid:0}]},
    {badTrigger:true},
    {bookmark:null}
  ];
  for(const options of cases){
    const db=simulatedDb(options);
    await assert.rejects(()=>adoptLegacyAndApplySection2Once(db),/section2_baseline_/);
    assert.equal(db.committed,0);
    assert.equal(db.customerWrites,0);
    assert.equal(db.applied.size,0);
  }
});

test("structural baseline plan never asserts historical migrations actually ran",()=>{
  const correct={
    ready:false,missing_prerequisites:["d1_migrations"],objects_present:1,objects_expected:13,
    missing_columns:[],migrations_recorded:[],
    migrations_missing:section2BootstrapMigrations.map(m=>m.name),
    missing_objects:expectedNew
  };
  const baseline={
    legacy_ledger_missing:true,expected_objects:33,matching_objects:33,
    missing_objects:[],missing_columns:[],lark_0014_table_shape_matches:true
  };
  const ddl={
    ddl_matches:true,matching_ddl:33,ddl_mismatches:[],historical_execution_proven:false
  };
  assert.deepEqual(section2LedgerReconciliationPlan(correct,baseline,ddl),{
    eligible:true,
    state:"verified_baseline_ready_for_explicit_owner_adoption",
    automatic_execution:false,
    approval_action_available:true,
    recorded_history_will_be_structural_adoption:true
  });
  for(const faulty of [
    {...correct,missing_prerequisites:[]},
    {...correct,missing_objects:[]},
    {...correct,migrations_recorded:[section2BootstrapMigrations[0].name]}
  ]) {
    assert.equal(section2LedgerReconciliationPlan(faulty,baseline,ddl).eligible,false);
  }
  assert.equal(section2LedgerReconciliationPlan(correct,baseline,
    {...ddl,matching_ddl:30,ddl_matches:false}).eligible,false);
});

test("owner POST only; no GET/cron and no baseline adoption through public intake",async()=>{
  const route=await readFile(new URL("../../../functions/api/crm/section2-adopt-baseline.ts",import.meta.url),"utf8");
  const view=await readFile(new URL("../../../crm/setup/setup.js",import.meta.url),"utf8");
  const schema=await readFile(new URL("../../../functions/api/crm/section2-schema.ts",import.meta.url),"utf8");
  assert.match(route,/onRequestPost/);
  assert.doesNotMatch(route,/onRequestGet|onScheduled/);
  assert.match(route,/requireOwner/);
  assert.match(route,/same-origin/);
  assert.match(route,/ADOPT_VERIFIED_BASELINE_AND_APPLY_0015_0016/);
  assert.match(view,/baseline_reconciliation\?\.eligible/);
  assert.match(view,/baselineConsent\.checked/);
  assert.match(schema,/section2LedgerReconciliationPlan/);
  assert.doesNotMatch(schema,/\.batch\(|onRequestPost/);
});
