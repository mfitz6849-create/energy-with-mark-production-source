// Private historical research is not a public source asset. Exact, verified archive identities only.
export const WHY_PROPOSALS=Object.freeze({"key":"owner/repository-privacy/20261207/acquisition-why-proposals/0021d70ab1c29f5295ecf5d9734a7a4a1dccf47ed4f045c05cff0ed1564753ac.json","sha256":"0021d70ab1c29f5295ecf5d9734a7a4a1dccf47ed4f045c05cff0ed1564753ac","bytes":6827,"schema":"ewm-acquisition-why-proposals-v1","field":"rows","count":15});
export const RUN108=Object.freeze({"key":"owner/repository-privacy/20261207/national-run108-reviewed/0fc4fc5300a5e945a145fa88c317789452deece982f245874db2a0774dad2807.json","sha256":"0fc4fc5300a5e945a145fa88c317789452deece982f245874db2a0774dad2807","bytes":376920,"schema":"ewm-national-research-staged-v1","field":"rows","count":619});
export const V5_ARCHIVE=Object.freeze({"key":"owner/repository-privacy/20261207/v5-historical-research/b0cfd877d9efaa5e5683af33cc9a6eaf5239107b4ffd28a0e9b7cbce233cb234.json","sha256":"b0cfd877d9efaa5e5683af33cc9a6eaf5239107b4ffd28a0e9b7cbce233cb234","bytes":462327,"schema":"ewm-v5-historical-research-v1","field":"research_items","count":900});
export const RESEARCH_SNAPSHOT=Object.freeze({"key":"owner/repository-privacy/20261207/national-research-snapshot/747340f33f843cdc033a97e92c71ec15b0641dd2080fceffb8f8d1f55ae67ebc.json","sha256":"747340f33f843cdc033a97e92c71ec15b0641dd2080fceffb8f8d1f55ae67ebc","bytes":3371,"schema":"ewm-national-intelligence-owner-status-v1","field":null,"count":null});

export async function loadProtectedArchive(bucket,spec){
 if(!bucket||typeof bucket.get!=="function")return null;
 try{
  const obj=await bucket.get(spec.key);
  if(!obj||obj.size!==spec.bytes||obj.size>1024*1024)return null;
  const bytes=await obj.arrayBuffer();
  if(bytes.byteLength!==spec.bytes)return null;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  if(digest!==spec.sha256)return null;
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(value?.schema!==spec.schema||!value||typeof value!=="object"||Array.isArray(value))return null;
  if(spec.field&&(!Array.isArray(value[spec.field])||value[spec.field].length!==spec.count))return null;
  return value;
 }catch{return null;}
}
