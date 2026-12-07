// Bounded retries for idempotent private-media intake only. Approval and
// publication requests must never pass through this transport.
export async function transferWithRetry(url,options={},fetcher=fetch,pause=ms=>new Promise(r=>setTimeout(r,ms))){
 if(!['/api/crm/media-staging','/api/crm/artwork-staging'].includes(url))
  throw Error('Unsupported private transfer destination.');
 for(let attempt=0;attempt<3;attempt++){
  let response;
  try{response=await fetcher(url,options);}
  catch(error){
   if(error?.name==='AbortError'||!(error instanceof TypeError)||attempt===2)throw error;
   await pause(500*(attempt+1));continue;
  }
  if(![429,500,502,503,504].includes(response.status)||attempt===2)return response;
  try{await response.body?.cancel();}catch{}
  await pause(500*(attempt+1));
 }
}
