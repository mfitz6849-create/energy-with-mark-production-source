// Small, private RESEARCH-ONLY campaign packets from the existing hourly ChatGPT task.
// Never routes research packets to the Lark prospect sender or changes contact-ready evidence.
import {initialPlan,checkPlan,effectiveCycle} from "../../../functions/campaign-directions.mjs";
const FROM="mark.fitzpatrick@classaenergy.com.au",TO="mark@energywithmark.com.au";
const SUBJECT=/^EWM CAMPAIGN RESEARCH V2 ([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const PREFIX="owner/campaign-direction/v1/";
const good=(s,max)=>typeof s==="string"&&s.trim().length>0&&s.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(s);
const isoDay=s=>typeof s==="string"&&/^20\d\d-\d\d-\d\d$/.test(s)&&!Number.isNaN(Date.parse(s+"T12:00:00Z"));
const officialUrl=s=>typeof s==="string"&&s.length<700&&/^https:\/\/[^\s/]+\.[^\s/]+\//i.test(s);
const localDay=now=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
async function plan(env){
 const obj=await env.EWM_MEDIA.get(PREFIX+"current.json");
 if(!obj)return initialPlan();
 const data=await obj.json();
 if(checkPlan(data))throw Error("campaign_plan_invalid");
 return data;
}
const ack=(id,batchId,campaignId,state,count,note,now)=>({
 schema:"ewm-campaign-research-receipt-v2",batch_id:batchId,
 source_message_id:id,campaign_id:campaignId,status:state,records:count,note,
 created_at:now.toISOString(),external_emails_sent:0,contact_permission_changed:false
});
export function parseResearchPacket(message,body){
 const subject=SUBJECT.exec(String(message?.subject||""));
 if(!subject)return {ok:false,ignore:true,reason:"not_campaign_research"};
 if(String(message?.head_from?.mail_address||"").toLowerCase()!==FROM ||
   !(Array.isArray(message.to)&&message.to.some(x=>String(x?.mail_address||"").toLowerCase()===TO)))
  return {ok:false,reason:"internal_sender_or_recipient_mismatch"};
 const raw=String(body||"");
 if(!raw||new TextEncoder().encode(raw).length>24000)return {ok:false,reason:"research_packet_size_invalid"};
 let d;try{d=JSON.parse(raw)}catch{return {ok:false,reason:"research_packet_not_json"};}
 if(!d||d.schema!=="ewm-campaign-research-v2"||d.batch_id?.toLowerCase()!==subject[1].toLowerCase()||
   typeof d.campaign_id!=="string"||!Number.isInteger(d.instruction_revision)||d.instruction_revision<1||
   d.producer_checks_complete!==true||!Array.isArray(d.research)||
   d.research.length<1||d.research.length>8)return {ok:false,reason:"research_packet_contract_invalid"};
 if(d.research.some(r=>!r||!good(r.business,160)||!officialUrl(r.source_url)||
   !good(r.why,600)||!isoDay(r.checked_at)||!good(r.next_step,500)))
  return {ok:false,reason:"research_evidence_fields_missing"};
 return {ok:true,batch:d,batch_id:subject[1].toLowerCase()};
}
export async function processCampaignResearchMessages(env,messages,bodyText,now=new Date()){
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",accepted:0};
 if(!env?.EWM_MEDIA)return {status:"private_storage_unavailable",accepted:0};
 const matching=(messages||[]).slice(0,100).filter(m=>SUBJECT.test(String(m?.subject||""))).slice(0,3);
 if(!matching.length)return {status:"no_campaign_research_handoffs",accepted:0};
 let accepted=0,duplicate=0,held=0;
 const directions=await plan(env),today=localDay(now);
 for(const message of matching){
  const parsed=parseResearchPacket(message,bodyText(message));
  if(!parsed.ok){held++;continue}
  const d=parsed.batch,c=directions.campaigns.find(x=>x.id===d.campaign_id),batchId=parsed.batch_id;
  const receiptKey=PREFIX+"receipts/"+batchId+".json";
  if(await env.EWM_MEDIA.head(receiptKey)){duplicate++;continue}
  const cycle=c?effectiveCycle(c,today):null;
  const allowed=c&&["research","active"].includes(c.status)&&cycle.starts<=today&&today<cycle.expires&&
    d.instruction_revision===directions.revision;
  // Store only for active, matching campaign versions; stale or unknown packets
  // stay in the original private Lark mailbox and cannot be misassigned.
  if(!allowed){held++;continue}
  const packetKey=PREFIX+"research/"+batchId+".json";
  await env.EWM_MEDIA.put(packetKey,JSON.stringify({
   schema:d.schema,recipient_campaign_id:c.id,batch_id:batchId,revision:d.instruction_revision,
   received_at:now.toISOString(),source_message_id:String(message.message_id||""),research:d.research,
   status:"research_only_unapproved_for_sending"
  }),{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  const receipt=ack(String(message.message_id||""),batchId,c.id,"research_saved",d.research.length,
    "Saved privately for the named campaign. No email was approved or sent.",now);
  await env.EWM_MEDIA.put(receiptKey,JSON.stringify(receipt),{
   httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"},
   customMetadata:{campaign_id:c.id,status:"research_saved",records:String(d.research.length),
    batch_id:batchId,received_at:receipt.created_at}
  });
  accepted++;
 }
 return {status:"campaign_research_processed",accepted,duplicate,held,external_emails_sent:0};
}
