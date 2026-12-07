import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {PRIVATE_STUDIO_CATALOGUES,validPrivateStudioCatalogues,loadPrivateStudioCatalogues} from "../../functions/private-studio-catalogues.mjs";
test("Protected catalogue archive fails closed on absent, altered or incomplete data",async()=>{
 assert.equal(validPrivateStudioCatalogues(null),false);
 assert.equal(validPrivateStudioCatalogues({catalogues:{}}),false);
 assert.equal(await loadPrivateStudioCatalogues(null),null);
 assert.equal(await loadPrivateStudioCatalogues({get:async()=>null}),null);
 assert.equal(await loadPrivateStudioCatalogues({get:async()=>({size:PRIVATE_STUDIO_CATALOGUES.bytes,arrayBuffer:async()=>new ArrayBuffer(PRIVATE_STUDIO_CATALOGUES.bytes)})}),null);
});
test("Owner inventory routes use protected catalogues after authentication",()=>{
 const library=readFileSync(new URL("../../functions/api/crm/studio-library.ts",import.meta.url),"utf8");
 const pulse=readFileSync(new URL("../../functions/api/crm/research-pulse.ts",import.meta.url),"utf8");
 assert.ok(library.indexOf("await auth(request,env)")<library.indexOf("await loadPrivateStudioCatalogues(env.EWM_MEDIA)"));
 assert.ok(pulse.indexOf("await requireOwner(request,env)")<pulse.indexOf("loadPrivateStudioCatalogues(env.EWM_MEDIA)"));
 assert.match(library,/if\(!catalogues\)return response/);
 assert.match(pulse,/if\(!snapshot\|\|!archive\|\|!catalogues\)return json/);
 for(const name of ["studio-knowledge-catalog","studio-source-inventory"])assert.equal(existsSync(new URL("../../functions/"+name+".mjs",import.meta.url)),false);
});
