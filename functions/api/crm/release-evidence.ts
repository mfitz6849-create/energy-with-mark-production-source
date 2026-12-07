import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { isProjectPreviewHost, isVerifiedPreviewDatabase } from "../../preview-d1-isolation.mjs";
import { readOnlyReleaseCounts, buildReleaseEvidenceStatus } from "../../release-evidence-observer.mjs";

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{
  "cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer",
}});
// Aggregate observations only. Never issues a SQL mutation, writes PII into
// a status response, flips Preview flags, or claims provider acceptance.
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
  const url=new URL(request.url);
  if(!isOwnerApplicationHost(url.hostname)||!(await requireOwner(request,env))){
    return json({error:"Owner access required."},401);
  }
  if(url.search)return json({error:"No query parameters accepted."},400);
  try{
    const preview=isProjectPreviewHost(url.hostname);
    const flag=(env as Env & {EWM_PREVIEW_STAGE3C_REPORT_REVIEW?:string}).EWM_PREVIEW_STAGE3C_REPORT_REVIEW;
    const [counts,identity]=await Promise.all([
      readOnlyReleaseCounts(env.DB),
      preview?isVerifiedPreviewDatabase(env):Promise.resolve(false),
    ]);
    return json(buildReleaseEvidenceStatus({
      hostname:url.hostname,previewDatabaseVerified:identity,stage3cFlag:flag,
      counts,checkedAt:new Date().toISOString(),
    }),counts.complete?200:206);
  }catch{
    return json({error:"Read-only release observations unavailable; no database changes were attempted."},503);
  }
};
