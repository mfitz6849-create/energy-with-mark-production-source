import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { normalizeOwnerBillReview } from "../../owner-bill-review.mjs";
import { assessmentCaseIsActive } from "../../assessment-case-state.mjs";

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{
  "cache-control":"private, no-store","x-content-type-options":"nosniff",
}});
type ReviewRequest={enquiry_id?:unknown;document_id?:unknown;confirmed?:unknown;review_note?:unknown;facts?:unknown};

export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
  const url=new URL(request.url);
  const owner=isOwnerApplicationHost(url.hostname)?await requireOwner(request,env):null;
  if(!owner)return json({error:"Owner access required."},401);
  if(request.headers.get("origin")!==url.origin)return json({error:"Same-origin owner review required."},403);
  if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
    return json({error:"Send the source review as JSON."},415);
  let raw:string;
  try{raw=await request.text()}catch{return json({error:"The source review could not be read."},400)}
  if(new TextEncoder().encode(raw).byteLength>5500)return json({error:"Review exceeds the permitted size."},413);
  let input:ReviewRequest;
  try{input=JSON.parse(raw) as ReviewRequest}catch{return json({error:"Review information is not valid JSON."},400)}
  const enquiryId=typeof input.enquiry_id==="string"?input.enquiry_id:"";
  const documentId=typeof input.document_id==="string"?input.document_id:"";
  if(!/^[a-f0-9-]{36}$/i.test(enquiryId)||!/^[a-f0-9-]{36}$/i.test(documentId))
    return json({error:"Choose an existing enquiry and its bill file."},400);
  const review=normalizeOwnerBillReview(input);
  if(!review.ok)return json({error:"Check the selected bill facts and record a short source-review note.",reason:review.error},422);
  try{
    const source=await env.DB.prepare(
      "SELECT b.id,b.sha256,b.enquiry_id,e.opportunity_id,e.status,o.stage "+
      "FROM bill_documents b JOIN enquiries e ON e.id=b.enquiry_id "+
      "JOIN opportunities o ON o.id=e.opportunity_id "+
      "WHERE b.id=? AND e.id=? LIMIT 1"
    ).bind(documentId,enquiryId).first<{
      id:string;sha256:string;enquiry_id:string;opportunity_id:string;status:string;stage:string
    }>();
    if(!source)return json({error:"This bill is no longer stored against that enquiry."},404);
    if(!assessmentCaseIsActive(source.status,source.stage))
      return json({error:"This enquiry is closed and cannot receive a new bill review."},409);
    if(!/^[a-f0-9]{64}$/i.test(source.sha256))
      return json({error:"The source file has no verified checksum."},409);
    const now=new Date().toISOString();
    const details={
      source_document_id:source.id,source_sha256:source.sha256.toLowerCase(),
      reviewed_at:now,reviewed_by:owner.email,
      review_note:review.review_note,facts:review.facts,
      owner_compared_to_original:true,independent_bill_arithmetic_verified:false,
      automatic_customer_send:false,permission_to_share_with_chatgpt:false,
    };
    await env.DB.prepare(
      "INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) "+
      "VALUES (?,?,?,'owner_bill_source_facts_reviewed',?,?,?)"
    ).bind(crypto.randomUUID(),enquiryId,source.opportunity_id,
      "Owner compared selected electricity bill fields with the original source",
      JSON.stringify(details),now).run();
    return json({ok:true,verified_fields:review.facts.length,source_sha256:source.sha256,
      status:"owner_compared_to_original_not_independently_audited",customer_contacted:false},201);
  }catch(error){
    console.error("Owner bill-fact review failed",error instanceof Error?error.message:"unknown");
    return json({error:"Source review could not be saved. Existing bill files were not changed."},503);
  }
};
