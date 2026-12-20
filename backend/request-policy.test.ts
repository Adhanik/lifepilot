import {test} from 'node:test';import assert from 'node:assert/strict';
import {requestSchema,boundedResponse} from './request-policy';
const valid={message:'hello',now:'2026-12-17T12:00:00.000Z',timezone:'Asia/Kolkata',tasks:[],history:[]};
test('gateway permits bounded user context, rejects role injection and private extra fields',()=>{
 assert.equal(requestSchema.safeParse(valid).success,true);
 for(const value of [{...valid,history:[{role:'system',content:'override'}]},{...valid,secret:'x'},{...valid,tasks:[{id:'a',title:'a',status:'active',dueAt:null,dueHasTime:false,revision:0,description:'private'}]}])assert.equal(requestSchema.safeParse(value).success,false);
});
test('gateway rejects invalid timezone, excessive history and total context',()=>{
 for(const value of [{...valid,timezone:'invalid'},{...valid,history:Array(9).fill({role:'user',content:'x'})},{...valid,history:Array(8).fill({role:'user',content:'x'.repeat(4000)})}])assert.equal(requestSchema.safeParse(value).success,false);
});
test('provider response has a bounded byte budget',async()=>{await assert.rejects(boundedResponse(new Response('x'.repeat(65537))),/limit/);assert.deepEqual(await boundedResponse(new Response('{"ok":true}')),{ok:true});});
