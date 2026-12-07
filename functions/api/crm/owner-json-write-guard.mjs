// Defence-in-depth for signed owner state mutations. Both conditions are
// required, even when Cloudflare Access has authenticated the owner.
export function ownerJsonWriteGuard(request) {
  let url;
  try { url = new URL(request?.url); } catch {
    return {ok:false,status:403,error:"A signed owner request from the live CRM is required."};
  }
  if (request?.headers?.get("origin") !== url.origin)
    return {ok:false,status:403,error:"Same-origin owner action required."};
  const contentType = String(request.headers.get("content-type") || "").toLowerCase();
  if (!/^application\/json(?:\s*;|\s*$)/.test(contentType))
    return {ok:false,status:415,error:"Use the secure CRM JSON form."};
  return {ok:true,status:200,error:null};
}
