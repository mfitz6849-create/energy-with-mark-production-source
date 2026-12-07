import { requireOwner, type Env } from "../../_auth";
import { APPROVED_WORKFLOWS, WORKFLOW_AUDIT_VERSION } from "../../approved-190-workflow-register.mjs";
export const onRequestGet: PagesFunction<Env> = async ({request, env}) => {
 const url=new URL(request.url);
 if(url.hostname.toLowerCase()!=="energywithmark.com.au" || !(await requireOwner(request,env)))
  return Response.json({error:"Owner access required."},{status:401,headers:{"cache-control":"private, no-store"}});
 return Response.json({
  source:"Energy_With_Mark_Section_by_Section_Audit_v2.33.md",version:WORKFLOW_AUDIT_VERSION,
  reviewed_workflow_specifications:APPROVED_WORKFLOWS.length,
  evidence_policy:"Reviewing a specification or deploying code does not establish Ready, In Use or Operational for any workflow.",
  by_section:Array.from({length:12},(_,i)=>({section:i+1,workflows:APPROVED_WORKFLOWS.filter(w=>w.section===i+1).length})),
  workflows:APPROVED_WORKFLOWS.map(w=>({...w,stage:{ready:"unverified",in_use:"unverified",operational:"unverified"},evidence_status:"no_workflow_specific_certification_in_this_register"}))
 },{headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
};
