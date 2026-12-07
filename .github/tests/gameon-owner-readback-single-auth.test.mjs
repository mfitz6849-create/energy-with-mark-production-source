import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const direct=readFileSync(new URL("../../functions/api/crm/gameon-preview-import.ts",import.meta.url),"utf8");
const recovery=readFileSync(new URL("../../functions/api/crm/gameon-recovery-status.ts",import.meta.url),"utf8");
test("Game On intake verifies Access owner and same origin before passing trusted readback context",()=>{
  assert.ok(direct.includes("await requireOwner(request,env)"));
  assert.ok(direct.includes('request.headers.get("origin")'));
  assert.ok(direct.includes("handleGameOnRecoveryReadback(request,env,packet,true)"));
});
test("Direct standalone readback still requires signed owner identity and same origin",()=>{
  assert.ok(recovery.includes("ownerAlreadyVerified=false"));
  assert.ok(recovery.includes("!ownerAlreadyVerified&&!(await requireOwner(request,env))"));
  assert.ok(recovery.includes('request.headers.get("origin")!==url.origin'));
  assert.ok(recovery.includes('onRequestPost:PagesFunction<Env>=async({request,env})=>handleGameOnRecoveryReadback(request,env)'));
});
