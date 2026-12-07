function normalAddress(value){return String(value||"").trim().toLowerCase()}

// A Lark send response confirms provider acceptance. Confirm a Sent-folder
// entry only when the synced provider row agrees on message ID, folder,
// recipient and subject. This does not claim recipient delivery or readership.
export function exactSentFolderMatch(row){
 if(!row||!row.provider_message_id||row.provider_message_id!==row.message_id||row.folder_id!=="SENT")return false;
 if(!row.expected_subject||row.expected_subject!==row.sent_subject)return false;
 if(!normalAddress(row.contact_email))return false;
 let recipients;
 try{recipients=JSON.parse(row.to_json||"[]")}catch{return false}
 if(!Array.isArray(recipients))return false;
 return recipients.some(item=>normalAddress(item?.mail_address)===normalAddress(row.contact_email));
}

export function summarizeSentFolderEvidence(result,period,accepted){
 const unknown={current:null,previous:null,verified:false};
 if(result?.success!==true||!Array.isArray(result.results)||!Number.isSafeInteger(accepted?.current)||accepted.current<0||!Number.isSafeInteger(accepted?.previous)||accepted.previous<0)return unknown;
 const counts={current:0,previous:0},seenCounts={current:0,previous:0},ids=new Set();
 const boundaries=Object.fromEntries(["current","previous"].map(k=>[k,[Date.parse(period?.[k]?.start),Date.parse(period?.[k]?.end)]]));
 if(Object.values(boundaries).some(([start,end])=>!Number.isFinite(start)||!Number.isFinite(end)||start>=end))return unknown;
 for(const row of result.results){
  if(typeof row?.id!=="string"||!row.id||ids.has(row.id))return unknown;
  ids.add(row.id);const at=Date.parse(row.sent_at);
  const bands=Object.keys(boundaries).filter(k=>at>=boundaries[k][0]&&at<boundaries[k][1]);
  if(bands.length!==1)return unknown;
  const k=bands[0];seenCounts[k]++;if(exactSentFolderMatch(row))counts[k]++;
 }
 if(seenCounts.current!==accepted.current||seenCounts.previous!==accepted.previous)return unknown;
 return {...counts,verified:true};
}
