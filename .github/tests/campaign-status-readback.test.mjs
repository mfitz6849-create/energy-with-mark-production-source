import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readExistingCampaignLiveStatus} from "../../functions/campaign-live-readback.mjs";
import {existingCampaignLabel,existingCampaignEvidence,existingCampaignSyncEvidence} from "../../crm/acquisition/campaign-status.mjs";
import {EXISTING_CAMPAIGN_ID} from "../../functions/campaign-directions.mjs";

function fixture({campaign={status:"active",channel:"email"},latest={sent_at:"2026-11-13T03:46:57.000Z"},mailbox={last_synced_at:"2026-11-13T13:46:25.084Z"},failOn=""}={}) {
  const queries=[];
  const db={
    prepare(sql){
      queries.push(sql);
      return {
        bind(){return this;},
        async first(){
          if(failOn && sql.includes(failOn))throw Error("read unavailable");
          if(sql.includes("FROM acquisition_campaigns"))return campaign;
          if(sql.includes("FROM acquisition_outreach_deliveries"))return latest;
          if(sql.includes("FROM lark_mail_connection"))return mailbox;
          throw Error("Unexpected read");
        }
      };
    }
  };
  return {db,queries};
}

test("General Business status comes from its exact live CRM record, never the planning flag",async()=>{
  const {db,queries}=fixture();
  const live=await readExistingCampaignLiveStatus(db,EXISTING_CAMPAIGN_ID);
  assert.equal(live.verified,true);
  assert.equal(live.campaign_status,"active");
  assert.equal(live.accepted_history_checked,true);
  assert.equal(live.mailbox_sync_checked,true);
  assert.equal(existingCampaignLabel(live),"Active in CRM");
  assert.match(existingCampaignEvidence(live),/Lark-accepted outreach/);
  assert.match(existingCampaignEvidence(live),/does not confirm delivery/);
  assert.match(existingCampaignSyncEvidence(live),/does not prove.*bounce was reprocessed/);
  assert.equal(queries.length,3);
  assert.ok(queries.every(query=>/^\s*SELECT\b/i.test(query)),"The status helper must be read only");
  assert.ok(queries.some(query=>/campaign_id=\?/.test(query)),"Lark evidence must be scoped to this campaign");
});
test("A paused CRM campaign must never be displayed as active from saved planning directions",async()=>{
  const {db}=fixture({campaign:{status:"paused",channel:"email"},latest:null});
  const live=await readExistingCampaignLiveStatus(db,EXISTING_CAMPAIGN_ID);
  assert.equal(existingCampaignLabel(live),"Paused in CRM");
  assert.match(existingCampaignEvidence(live),/No Lark-accepted email found/);
});
test("If CRM data is missing or unavailable, fail closed rather than claim sending or delivery",async()=>{
  assert.equal(existingCampaignLabel(await readExistingCampaignLiveStatus(null,EXISTING_CAMPAIGN_ID)),"CRM status not verified");
  const absent=await readExistingCampaignLiveStatus(fixture({campaign:null}).db,EXISTING_CAMPAIGN_ID);
  assert.equal(absent.verified,false);
  const failed=await readExistingCampaignLiveStatus(fixture({failOn:"FROM acquisition_campaigns"}).db,EXISTING_CAMPAIGN_ID);
  assert.equal(failed.verified,false);
  const partial=await readExistingCampaignLiveStatus(fixture({failOn:"FROM acquisition_outreach_deliveries"}).db,EXISTING_CAMPAIGN_ID);
  assert.equal(partial.verified,true);
  assert.equal(partial.accepted_history_checked,false);
  assert.match(existingCampaignEvidence(partial),/could not be checked/);
});
test("Readback is displayed without granting send authority or changing existing campaigns",()=>{
  const api=readFileSync(new URL("../../functions/api/crm/campaign-directions.ts",import.meta.url),"utf8");
  const ui=readFileSync(new URL("../../crm/acquisition/campaigns.mjs",import.meta.url),"utf8");
  const worker=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/index.js",import.meta.url),"utf8");
  assert.match(api,/publicPlanWithLiveReadback/);
  assert.match(api,/readExistingCampaignLiveStatus/);
  assert.match(ui,/existingCampaignLabel\(c\.live_crm\)/);
  assert.match(ui,/existingCampaignEvidence\(c\.live_crm\)/);
  assert.doesNotMatch(ui,/Existing outreach \(sending status unverified\)/);
  assert.match(worker,/processAcquisitionBounce\(env,message,messageTime\(message,syncedAt\),bodyText\(message\)\)/);
});
