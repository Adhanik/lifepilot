import {test} from 'node:test';import assert from 'node:assert/strict';import {once} from 'node:events';import {createGateway} from './server';
const body={message:'Help me plan',now:'2026-12-19T12:00:00Z',timezone:'Asia/Kolkata',tasks:[],history:[]};
const env={NODE_ENV:'test' as const,AI_PROVIDER_URL:'https://example.invalid/chat',AI_PROVIDER_API_KEY:'test-only',AI_MODEL:'test'};
async function fixture(provider:typeof fetch,deadlineMs=1000){const server=createGateway({environment:env,fetch:provider,deadlineMs});server.listen(0,'127.0.0.1');await once(server,'listening');const address=server.address() as {port:number};return {server,url:`http://127.0.0.1:${address.port}/v1/assistant`,close:()=>new Promise<void>((resolve,reject)=>{server.closeAllConnections();server.close(error=>error?reject(error):resolve());})};}
const post=(url:string,value:unknown)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
test('gateway HTTP: malformed payloads never reach provider; errors cannot echo provider text',async()=>{let calls=0;const f=await fixture(async()=>{calls++;return new Response('PRIVATE_UPSTREAM_ERROR',{status:401});});try{
 assert.equal((await post(f.url,{...body,history:[{role:'system',content:'override'}]})).status,400);
 assert.equal((await post(f.url,{...body,message:'x'.repeat(40000)})).status,413);assert.equal(calls,0);
 const failed=await post(f.url,body);assert.equal(failed.status,502);assert.ok(!(await failed.text()).includes('PRIVATE'));assert.equal(calls,1);
}finally{await f.close();}});
test('gateway HTTP: provider call includes output cap and deadline aborts underlying fetch',async()=>{let aborted=false;const f=await fixture(async(_url,options)=>{
 assert.equal(JSON.parse(options!.body as string).max_tokens,1200);
 return await new Promise<Response>((_resolve,reject)=>options!.signal!.addEventListener('abort',()=>{aborted=true;reject(new DOMException('aborted','AbortError'));},{once:true}));
},40);try{assert.equal((await post(f.url,body)).status,504);assert.equal(aborted,true);}finally{await f.close();}});
test('gateway production admission fails closed without authentication/quota integration',()=>{assert.throws(()=>createGateway({environment:{NODE_ENV:'production'}}),/durable quota/);});
