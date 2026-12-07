// Historical source data is stored only in the existing private CRM bucket.
// These are exact content identifiers, not public URLs or credentials.
export const RESEARCH_SEED=Object.freeze({
 key:"owner/repository-privacy/20261207/owner-research/70ae60023831f8cb21975a7aa2960211f37c3327c02c17ab5373cdad48cc7f5d.json",
 sha256:"70ae60023831f8cb21975a7aa2960211f37c3327c02c17ab5373cdad48cc7f5d",
 bytes:82724,schema:"ewm-owner-verified-research-seed-v1",rows:93
});
export const OBSERVATION_SEED=Object.freeze({
 key:"owner/repository-privacy/20261207/first-six-observations/ad6ea70c4c31a3eea63bda96b49becd652a230793869a7acc96973055a3c8687.json",
 sha256:"ad6ea70c4c31a3eea63bda96b49becd652a230793869a7acc96973055a3c8687",
 bytes:2716,schema:"ewm-source-scoped-observation-seed-v1",rows:6
});
export async function loadProtectedSeed(bucket,spec){
 if(!bucket||typeof bucket.get!=="function")return null;
 try{
  const obj=await bucket.get(spec.key);
  if(!obj||obj.size!==spec.bytes||obj.size>128*1024)return null;
  const bytes=await obj.arrayBuffer();
  if(bytes.byteLength!==spec.bytes)return null;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  if(digest!==spec.sha256)return null;
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(value?.schema!==spec.schema||!Array.isArray(value.rows)||value.rows.length!==spec.rows)return null;
  return value;
 }catch{return null;}
}
