import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compactWorkflowOutcomes,safeStageOutcome} from "./operational-outcome-evidence.js";
import {runScheduledAcquisitionOutreach} from "./index.js";

const source=readFileSync(new URL("./index.js",import.meta.url),"utf8");
const businessHours=new Date("2026-11-23T00:00:00Z");

test("mail transport is inside scheduled finally, not after an earlier fatal Lark catch",()=>{
 const start=source.indexOf("async function scheduledSync(env) {");
 const catchAt=source.indexOf("  } catch (error) {",start);
 const finallyAt=source.indexOf("  } finally {",catchAt);
 const diagnosticAt=source.indexOf("    await runIndependentMailTransport(env,stages);",finallyAt);
 const legacyWaitAt=source.indexOf("    await Promise.all([studioIntake,finishedPosts,scheduleEvidence,publishingQueue]);",finallyAt);
 const summaryAt=source.indexOf("  const summary = { mail_status: mailStatus,stages };",finallyAt);
 assert.ok(start>0&&catchAt>start&&finallyAt>catchAt);
 assert.ok(diagnosticAt>finallyAt&&diagnosticAt<legacyWaitAt&&legacyWaitAt<summaryAt);
 assert.equal(source.split("await runIndependentMailTransport(env,stages);").length-1,1,
   "Only one transport pass runs per Cron");
 assert.match(source.slice(catchAt,finallyAt),/if \(failureState === "failed"\)[\s\S]*?throw new Error\(safeCode\)/);
});

test("existing outcome telemetry retains IMAP and SMTP diagnostic results",()=>{
 const stages={
  native_agents:safeStageOutcome("native_agents",{status:"ok"}),
  imap_inbound:safeStageOutcome("imap_inbound",
   {status:"backlog_in_progress",processed:8,replies:1,bounces:0,remaining:7}),
  smtp_auth_probe:safeStageOutcome("smtp_auth_probe",{status:"authenticated"})
 };
 const report=compactWorkflowOutcomes({mail_status:"blocked",stages},new Date("2026-11-22T00:00:00Z"));
 assert.equal(report.stages.length,3);
 const imap=report.stages.find(x=>x.name==="imap_inbound");
 assert.deepEqual(imap.counts,{processed:8,replies:1,bounces:0,remaining:7});
 assert.equal(report.stages.find(x=>x.name==="smtp_auth_probe").status,"authenticated");
});

test("global switch still prevents prospect emails even if IMAP and auth both succeeded",async()=>{
 const result=await runScheduledAcquisitionOutreach({
  ACQUISITION_OUTREACH_ENABLED:"false",
  EWM_IMAP_INBOUND_ENABLED:"true",
  EWM_OUTREACH_TRANSPORT:"smtp",
  EWM_SMTP_AUTH_PROBE_ENABLED:"true",
  EWM_SMTP_SEND_RELEASE:"owner_verified",
  EWM_LARK_MAIL_CLIENT_PASSWORD:"test-only"
 },businessHours,false,true);
 assert.equal(result.status,"disabled");
 assert.equal(result.attempted,0);
});


test("Production config selects SMTP while master sending remains hard-disabled",async()=>{
 const cfg=JSON.parse(readFileSync(new URL("../wrangler.jsonc",import.meta.url),"utf8"));
 assert.equal(cfg.vars.EWM_OUTREACH_TRANSPORT,"smtp");
 assert.equal(cfg.vars.ACQUISITION_OUTREACH_ENABLED,"false");
 assert.equal(cfg.vars.EWM_IMAP_INBOUND_ENABLED,"true");
 assert.deepEqual(cfg.triggers.crons,["*/15 * * * *"],"No additional scheduled task is permitted");
 const result=await runScheduledAcquisitionOutreach(cfg.vars,businessHours,false,true);
 assert.deepEqual(result,{status:"disabled",attempted:0,accepted_by_lark:0,held:0,deferred:0,uncertain:0});
 const failedInbound=await runScheduledAcquisitionOutreach(
  {...cfg.vars,ACQUISITION_OUTREACH_ENABLED:"true"},businessHours,false,false);
 assert.equal(failedInbound.status,"smtp_inbound_not_reconciled");
 assert.equal(failedInbound.attempted,0);
 assert.match(source,/if\(env\?\.EWM_OUTREACH_TRANSPORT==="smtp"\)/);
 assert.match(source,/if\(env\?\.EWM_OUTREACH_TRANSPORT!=="smtp"\)/);
});
