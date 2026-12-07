// Daily low-cost watch of a few pre-approved government source directories.
// Change detection produces reviewable internal jobs, not factual grant claims.
import {KNOWLEDGE_SOURCES} from "./knowledge-directory.js";
import {ingestIntelligencePackage} from "./intelligence-intake.js";
const MAX_BYTES=250000;
const dayInMelbourne=now=>new Intl.DateTimeFormat("en-CA",
 {timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
async function digest(source){
 const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(source));
 return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
async function pageText(url,fetcher){
 let res;try{res=await fetcher(url,{method:"GET",redirect:"manual",
  headers:{accept:"text/html"},signal:AbortSignal.timeout(6000)})}catch{return null}
 if(!res.ok||res.redirected||!/text\/html/i.test(res.headers.get("content-type")||""))return null;
 const count=Number(res.headers.get("content-length")||0);
 if(count>MAX_BYTES)return null;
 if(!res.body)return null;
 const reader=res.body.getReader(),parts=[];let size=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel("bounded");return null}
   parts.push(value)}
 }finally{try{reader.releaseLock()}catch{}}
 let bytes=new Uint8Array(size),offset=0;
 for(const p of parts){bytes.set(p,offset);offset+=p.length}
 // Content hashes only monitor potential changes. We do not interpret any claim as verified.
 const html=new TextDecoder().decode(bytes);
 return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
  .replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,50000);
}
export async function watchOfficialIntelligenceSources(db,now=new Date(),fetcher=fetch){
 const day=dayInMelbourne(now);
 let checked=0,changed=0,unavailable=0,baseline=0,bootstrapped_finding=0;
 for(const source of KNOWLEDGE_SOURCES){
  const prior=await db.prepare("SELECT content_hash,last_checked_day FROM ewm_intelligence_source_watches WHERE id=?").bind(source.id).first();
  if(prior?.last_checked_day===day)continue;
  const content=await pageText(source.source_url,fetcher);
  if(!content){unavailable++;continue}
  const hash=await digest(content);
  const isNew=!prior?.content_hash;
  const isChanged=!!prior?.content_hash&&prior.content_hash!==hash;
  const nowIso=now.toISOString();
  await db.prepare("INSERT INTO ewm_intelligence_source_watches(id,source_url,content_hash,last_checked_day,checked_at,changed_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET source_url=excluded.source_url,content_hash=excluded.content_hash,last_checked_day=excluded.last_checked_day,checked_at=excluded.checked_at,changed_at=CASE WHEN ewm_intelligence_source_watches.content_hash<>excluded.content_hash THEN excluded.checked_at ELSE ewm_intelligence_source_watches.changed_at END")
   .bind(source.id,source.source_url,hash,day,nowIso,nowIso).run();
  checked++;
  if(isNew){
   baseline++;
   // One self-starting, official-source-verified finding. Not an eligibility claim.
   if(source.id==="aus-business-energy-funding"){
    const intake=await ingestIntelligencePackage(db,{
     schema:"ewm-business-intelligence-v1",
     findings:[{
      title:"Business energy grant eligibility differs between programmes and states",
      summary:"Australian Government energy funding guidance identifies several possible finance and grant pathways for businesses. The current conditions must be checked for each specific programme before Energy With Mark makes customer claims.",
      source_excerpt:"Eligibility requirements can differ significantly across programs and jurisdictions",
      source_url:"https://www.energy.gov.au/business/grants-and-funding",
      category:"grant",sector:"business",jurisdiction:"Australia",
      applicability:"Potential business energy projects require case-specific eligibility review"
     }]
    },fetcher);
    if(intake.inserted)bootstrapped_finding+=intake.inserted;
   }
  }
  if(isChanged){
   changed++;
   // Route possible change to an expert; never infer opening/eligibility from page hash.
   await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,source_url,evidence_json) VALUES(?,?,?,?,'delegated',3,'/crm/library/','intelligence_source_change',?,?,?)")
    .bind(crypto.randomUUID(),"knowledge_research","Review changed government information: "+source.title,
     "This official information page changed since the previous observed copy. Determine what actually changed, check eligibility and dates, then create a new source-backed finding if relevant.",
     "watch:"+source.id+":"+day,source.source_url,
     JSON.stringify({observed_on:day,source_url:source.source_url,reason:"official_page_content_hash_changed",
      no_eligibility_claims_verified:true,public_publication:false})).run();
  }
 }
 return {status:"checked",checked,baseline,changed,unavailable,bootstrapped_finding,
  no_marketing_sends:true,no_unverified_grant_claims:true};
}
