import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../crm.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('function crmStoredDate('),source.indexOf('function renderLegacyPermissionReview('));
test('Today treats SQLite action dates as UTC in Melbourne browsers',()=>{
 const previous=process.env.TZ;
 try {
  for(const zone of ['Australia/Melbourne','UTC','America/Los_Angeles']){
   process.env.TZ=zone;
   const context=vm.createContext({Intl,Date,melbourneDay:new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Melbourne',year:'numeric',month:'2-digit',day:'2-digit'})});
   vm.runInContext(helper,context);
   assert.equal(vm.runInContext("crmStoredDate('2026-10-27 17:23:43').toISOString()",context),'2026-10-27T17:23:43.000Z');
   assert.equal(vm.runInContext("melbourneDayKey('2026-10-27 17:23:43')",context),'2026-10-28');
   assert.equal(vm.runInContext("melbourneDayKey('2026-10-25T23:08:50Z')",context),'2026-10-26');
  }
 } finally {if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
});
