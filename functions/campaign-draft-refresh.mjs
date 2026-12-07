// One bounded, owner-triggered reconciliation after a campaign message edit.
// Never edits delivered/in-flight mail, reuses original unsubscribe tokens, and
// resets changed drafts to HELD so old exact-body approvals cannot authorise new copy.
import {renderCampaignMessage,campaignMessage} from "./campaign-message.mjs";
import {withApprovedEmailSignature} from "./owner-signature.mjs";
const URL_TOKEN=/https:\/\/energywithmark\.com\.au\/api\/acquisition-unsubscribe\?token=[A-Za-z0-9_-]+/;
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,"0")).join("");
export async function refreshUnsentCampaignDrafts(env,campaign){
 const message=campaignMessage(campaign);
 if(!message||!env?.DB?.prepare)return {status:"unavailable",refreshed:0,held:0,skipped:0};
 const db=env.DB;
 const {results=[]}=await db.prepare(`SELECT d.id,d.subject,d.body,d.body_sha256,d.status,d.eligibility_snapshot_json,
   p.organization_name,p.contact_name,p.verified_facts
 FROM acquisition_outreach_drafts d JOIN acquisition_prospects p ON p.id=d.prospect_id
 WHERE d.campaign_id=? AND d.status IN ('held','review_ready')
 AND CASE WHEN json_valid(d.eligibility_snapshot_json)
   THEN json_extract(d.eligibility_snapshot_json,'$.email_message_revision') IS NOT ? ELSE 1 END
 AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id
   AND x.status IN ('sent','sending','uncertain'))
 ORDER BY d.created_at DESC,d.id DESC LIMIT 60`).bind(campaign.id,message.revision).all();
 let refreshed=0,held=0,skipped=0,conflicts=0;
 for(const d of results){
  let snapshot;try{snapshot=JSON.parse(String(d.eligibility_snapshot_json||"{}"))}catch{snapshot=null;}
  const snapshotValid=!!snapshot&&typeof snapshot==='object'&&!Array.isArray(snapshot);
  if(snapshotValid&&snapshot.email_message_revision===message.revision){skipped++;continue;}
  // Preserve original evidence and refuse concurrent changes.
  const identity=[d.id,campaign.id,d.status,d.subject,d.body,d.body_sha256,d.eligibility_snapshot_json];
  const token=String(d.body||"").match(URL_TOKEN)?.[0];
  if(!token||!snapshotValid){
   const row=await db.prepare(`UPDATE acquisition_outreach_drafts SET status='held'
    WHERE id=? AND campaign_id=? AND status=? AND status='review_ready'
    AND subject=? AND body=? AND body_sha256=? AND eligibility_snapshot_json=?
    AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries x
      WHERE x.draft_id=acquisition_outreach_drafts.id AND x.status IN ('sent','sending','uncertain'))`)
    .bind(...identity).run();
   const changes=Number(row?.meta?.changes||0);held+=changes;
   if(!changes&&d.status==='review_ready')conflicts++;else if(!changes)skipped++;
   continue;
  }
  let next;
  try{
   const rendered=renderCampaignMessage(campaign,d,d.verified_facts,token);
   if(!rendered){skipped++;continue;}
   const body=withApprovedEmailSignature(rendered.body);
   next={subject:rendered.subject,body,hash:await hash(body)};
  }catch{
   const stopped=await db.prepare(`UPDATE acquisition_outreach_drafts SET status='held'
    WHERE id=? AND campaign_id=? AND status=? AND status='review_ready'
    AND subject=? AND body=? AND body_sha256=? AND eligibility_snapshot_json=?
    AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x
      WHERE x.draft_id=acquisition_outreach_drafts.id AND x.status IN ('sent','sending','uncertain'))`)
    .bind(...identity).run();
   const changes=Number(stopped?.meta?.changes||0);held+=changes;
   if(!changes&&d.status==='review_ready')conflicts++;else if(!changes)skipped++;
   continue;
  }
  const snap=JSON.stringify({...snapshot,email_message_revision:message.revision,
   message_changed_by_owner:true,message_reapproval_required:true,send_requires_live_recheck:true});
  const result=await db.prepare(`UPDATE acquisition_outreach_drafts
   SET subject=?,body=?,body_sha256=?,eligibility_snapshot_json=?,status='held'
   WHERE id=? AND campaign_id=? AND status=? AND status IN ('held','review_ready')
    AND subject=? AND body=? AND body_sha256=? AND eligibility_snapshot_json=?
    AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x
      WHERE x.draft_id=acquisition_outreach_drafts.id AND x.status IN ('sent','sending','uncertain'))`)
   .bind(next.subject,next.body,next.hash,snap,...identity).run();
  const changes=Number(result?.meta?.changes||0);refreshed+=changes;
  if(!changes)conflicts++;
 }
 return {status:conflicts?"needs_review":"reconciled_unsent_only",refreshed,held,skipped,conflicts,limited:results.length===60,
  note:"Changed drafts remain held for review. Original approvals and sent messages are untouched."};
}
