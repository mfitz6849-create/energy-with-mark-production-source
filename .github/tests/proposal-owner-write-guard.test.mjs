import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ownerJsonWriteGuard} from "../../functions/api/crm/owner-json-write-guard.mjs";
const url="https://energywithmark.com.au/api/crm/proposal-lifecycle";
function req(origin,contentType){
 return new Request(url,{method:"POST",headers:{...(origin?{origin}:{}),...(contentType?{"content-type":contentType}:{})},body:"{}"});
}
test("signed proposal writes require a matching Origin and JSON media type",()=>{
 assert.equal(ownerJsonWriteGuard(req("https://energywithmark.com.au","application/json")).ok,true);
 assert.equal(ownerJsonWriteGuard(req("https://energywithmark.com.au","application/json; charset=utf-8")).ok,true);
 assert.equal(ownerJsonWriteGuard(req("https://foreign.invalid","application/json")).status,403);
 assert.equal(ownerJsonWriteGuard(req(null,"application/json")).status,403);
 assert.equal(ownerJsonWriteGuard(req("https://energywithmark.com.au","text/plain")).status,415);
 assert.equal(ownerJsonWriteGuard(req("https://energywithmark.com.au","application/x-www-form-urlencoded")).status,415);
});
test("all four proposal/project owner write APIs apply the guard before parsing input",()=>{
 for(const route of ["proposal-readiness","proposal-evidence","proposal-lifecycle","project-milestones"]){
  const source=readFileSync(new URL("../../functions/api/crm/"+route+".ts",import.meta.url),"utf8");
  const a=source.indexOf("ownerJsonWriteGuard(request)");
  const b=source.indexOf("await request.text()",a);
  assert.ok(a>0&&b>a,route);
 }
});
