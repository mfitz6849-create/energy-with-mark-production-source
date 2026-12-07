// Pure source-reference version screening. Does not validate rights, publish or modify storage.
// Later revisions of the SAME artwork format supersede older candidates for owner intake.
// Historical source rows remain visible and unchanged.
export function screenRecentStudioCandidates(records){
 if(!Array.isArray(records)||records.length>200)throw new Error("Source catalog outside supported bounds.");
 const keyOf=r=>{
  const id=String(r?.source_id||"");
  const video=r?.kind==="video"?id.match(/^(EWM_VIDEO_[0-9]{3})(?:_R([1-9][0-9]*))?$/):null;
  if(video)return {group:video[1],revision:video[2]?Number(video[2]):1};
  const revision=r?.kind==="static_artwork"?id.match(/^(.*)_V([0-9]{1,4})$/):null;
  return revision?{group:revision[1],revision:Number(revision[2])}:{group:id,revision:0};
 };
 const winners=new Map(),duplicates=new Set(),byRevision=new Map();
 for(const r of records){
  const {group,revision}=keyOf(r);
  if(!group)throw new Error("Catalog contains an empty source identifier.");
  // Compare complete identity at each revision, not the reduced winner record.
  // A conflicting claim stays held regardless of catalogue insertion order.
  const key=JSON.stringify([group,revision]);
  const prior=byRevision.get(key);
  if(prior&&(r.source_id!==prior.source_id||r.library_path!==prior.library_path||r.source_sha256!==prior.source_sha256))
   duplicates.add(group);
  else if(!prior)byRevision.set(key,r);
  const existing=winners.get(group);
  if(!existing||revision>existing.revision)winners.set(group,{revision,source_id:r.source_id});
 }
 return records.map(r=>{
  const {group,revision}=keyOf(r),winner=winners.get(group);
  const conflict=duplicates.has(group);
  const superseded=!conflict&&revision<winner.revision;
  return {...r,
   review_registration_state:conflict?"version_conflict":superseded?"superseded_source_candidate":"current_source_candidate",
   superseded_by:superseded?winner.source_id:null,
   eligible_for_owner_intake:!conflict&&!superseded
  };
 });
}
