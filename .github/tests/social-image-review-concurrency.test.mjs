import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../crm/social/standard-post-review.mjs',import.meta.url),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function harness(){
 const nodes=new Map(),events=new Map(),requests=[];
 function node(fragment=false){return {fragment,children:[],textContent:'',events:new Map(),append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items.flatMap(x=>x.fragment?x.children:[x])},addEventListener(k,fn){this.events.set(k,fn)}}}
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)},createElement(){return node()},createDocumentFragment(){return node(true)},addEventListener(k,fn){events.set(k,fn)}};
 const window={location:{hash:""},addEventListener(){},setInterval(){}};
 vm.runInNewContext(source,{document,window,URL,Event:class{},fetch:(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}))});
 const respond=(i,value)=>requests[i].resolve({ok:true,redirected:false,headers:{get:()=> 'application/json'},json:async()=>value});
 return {nodes,events,requests,respond};
}
test('a slow older refresh cannot duplicate or erase a newer image-review result',async()=>{
 const h=harness();h.nodes.get('ewm-standard-post-refresh').events.get('click')();
 h.respond(1,{batches:[]});await tick();
 h.respond(2,{variants:[]});await tick();
 assert.equal(h.nodes.get('ewm-standard-post-pending').children.length,1);
 h.requests[0].reject(new Error('old request failed'));await tick();
 assert.equal(h.nodes.get('ewm-standard-post-pending').children.length,1);
 assert.match(h.nodes.get('ewm-standard-post-status').textContent,/0 saved batches/);
 h.events.get('ewm-social-updated')();h.respond(3,{batches:[]});await tick();
 h.respond(4,{variants:[]});await tick();
 assert.equal(h.nodes.get('ewm-standard-post-pending').children.length,1);
});
