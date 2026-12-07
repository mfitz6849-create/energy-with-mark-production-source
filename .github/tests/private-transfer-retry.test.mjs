import test from 'node:test';
import assert from 'node:assert/strict';
import {transferWithRetry} from '../../crm/social/transfer-request.mjs';
const url='/api/crm/media-staging',pause=async()=>{};
test('transient transfer failures retry and converge on the confirmed response',async()=>{let calls=0;const r=await transferWithRetry(url,{},async()=>new Response('',{status:++calls<3?503:201}),pause);assert.equal(calls,3);assert.equal(r.status,201);});
test('permanent fingerprint or authorization failures never retry',async()=>{for(const status of [401,403,409,413,415]){let calls=0;await transferWithRetry(url,{},async()=>{calls++;return new Response('',{status})},pause);assert.equal(calls,1);}});
test('network failures are bounded and cannot loop indefinitely',async()=>{let calls=0;await assert.rejects(transferWithRetry(url,{},async()=>{calls++;throw new TypeError('network')},pause));assert.equal(calls,3);});
test('transport refuses approval and publishing endpoints',async()=>{let called=false;await assert.rejects(transferWithRetry('/api/crm/social-one-click-review',{},async()=>{called=true},pause));assert.equal(called,false);});
