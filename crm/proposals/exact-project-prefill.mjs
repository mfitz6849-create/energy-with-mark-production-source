// Source-safe convenience only: offer the same exact recorded project/version once.
// An owner-attested saved draft is NOT an independent OpenSolar or Class A verification.
import {matchingOwnerAttestedOpenSolarDraft} from "./proposal-draft-prerequisite.mjs";
import {matchingQualifiedProposalReview} from "./proposal-qualified-review.mjs";
export function uniqueRecordedProposalContext(events,currentAssessment){
 if(!Array.isArray(events)||!currentAssessment?.request_id||!currentAssessment?.report_sha256)return null;
 const eligible=new Map();
 for(const event of events){
  if(event?.action!=="draft_saved"||!event.opensolar_project_id||!event.proposal_version)continue;
  const draft=matchingOwnerAttestedOpenSolarDraft(events,{
   opensolarProjectId:event.opensolar_project_id,proposalVersion:event.proposal_version,currentAssessment
  });
  if(draft!==event)continue;
  const key=JSON.stringify([event.opensolar_project_id,event.proposal_version]);
  const qualified=matchingQualifiedProposalReview(events,{
   opensolarProjectId:event.opensolar_project_id,proposalVersion:event.proposal_version,assessment:currentAssessment,savedDraft:draft
  });
  eligible.set(key,{opensolar_project_id:event.opensolar_project_id,
   proposal_version:event.proposal_version,qualified_review_recorded:Boolean(qualified)});
 }
 return eligible.size===1?[...eligible.values()][0]:null;
}
