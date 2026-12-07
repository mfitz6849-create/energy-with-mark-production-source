// One lightweight, exact owner-approval source for Today and the guided job.
// Only independently read-back, current D1 batches are owner-ready.
// Producer QA is already completed; this confirms batch identity and private
// media integrity, not a second creative/rights/branding QA cycle.
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function isCurrentSocialApproval(batch,detail){
 return !!batch&&ID.test(String(batch.id||""))&&
  batch.status==="pending_owner_approval"&&SHA.test(String(batch.manifest_sha256||""))&&
  detail?.status==="pending_owner_approval"&&detail.approval_readiness==="current"&&
  detail.manifest_sha256===batch.manifest_sha256&&
  detail.batch_review?.batch_id===batch.id&&
  Array.isArray(detail.batch_review?.items)&&
  detail.batch_review.items.length>=1&&detail.batch_review.items.length<=10;
}

export async function loadReadySocialApprovals(read){
 const list=await read("/api/crm/social-workspace?pending_review=1");
 if(!Array.isArray(list?.batches))throw Error("The current social approval queue could not be verified.");
 const candidates=list.batches.filter(b=>b?.status==="pending_owner_approval"&&
  ID.test(String(b.id||""))&&SHA.test(String(b.manifest_sha256||""))).slice(0,12);
 const checked=await Promise.allSettled(candidates.map(b=>
  read("/api/crm/social-workspace?batch_review="+encodeURIComponent(b.id))));
 const batches=[],held=[];
 for(let i=0;i<candidates.length;i++){
  const b=candidates[i],result=checked[i];
  if(result.status==="fulfilled"&&isCurrentSocialApproval(b,result.value)){
   const x=result.value;
   batches.push({id:b.id,kind:"standard",status:"pending_owner_approval",
    title:String(x.batch_review.items[0]?.concept||"Finished social post").slice(0,240),
    manifest_sha256:b.manifest_sha256,items:x.batch_review.items});
  }else{
   const error=result.status==="rejected"?
    (result.reason instanceof Error?result.reason.message:"Source could not be checked"):
    "Media, publishing time or source verification is incomplete";
   held.push({id:b.id,reason:error.slice(0,240)});
  }
 }
 return {verified:true,batches,held,pending_count:candidates.length,
  capped:list.batches.length>=12};
}
