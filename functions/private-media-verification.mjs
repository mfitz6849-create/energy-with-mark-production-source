// Verify actual stored bytes, including the idempotent retry path. Metadata alone
// is not proof of a successful transfer. This never changes publication rights.
import {sha256} from './social-content-policy.mjs';
export async function verifyPrivateMedia(bucket,key,{sha256:hash,source_id,size,mime,kind}){
 const head=await bucket.head(key);
 if(!head||head.size!==size||head.customMetadata?.sha256!==hash||
  head.customMetadata?.source_id!==source_id||head.customMetadata?.source_kind!==kind||
  head.customMetadata?.state!=='held'||head.httpMetadata?.contentType!==mime)return false;
 const object=await bucket.get(key);
 if(!object||object.size!==size)return false;
 const bytes=new Uint8Array(await object.arrayBuffer());
 if(bytes.length!==size||await sha256(bytes)!==hash)return false;
 if(mime==='video/mp4')return bytes.length>=16&&String.fromCharCode(...bytes.subarray(4,8))==='ftyp';
 if(mime==='image/png')return bytes.length>=24&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(mime==='image/jpeg')return bytes.length>=64&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 return false;
}
