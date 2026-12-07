import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
test('verified Today fetches fresh data after an existing CRM change event',async()=>{
 const source=fs.readFileSync(new URL('../../crm/today-summary-view.mjs',import.meta.url),'utf8').replace(/^import .*;\r?\n/,'');
 const handlers=new Map();let reads=0;let contents=[];
 const node=()=>({textContent:'',append(){},setAttribute(){}});
 const root={replaceChildren(...items){contents=items;},append(...items){contents.push(...items);}};
 const context=vm.createContext({document:{querySelector:()=>root,createElement:node},window:{addEventListener:(name,fn)=>handlers.set(name,fn)},fetch:async()=>{reads++;return {ok:true,json:async()=>({day:'2026-10-28',ordered_plan:{items:[]},active_opportunities:{count:reads}})};}});
 vm.runInContext(source,context);await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(reads,1);assert.ok(contents.length>0);
 handlers.get('ewm:crm-changed')();await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(reads,2);assert.ok(contents.length>0);
});
