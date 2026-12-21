import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';import {resolve} from 'node:path';import ts from 'typescript';
import * as consent from './cloud-consent';
const req=createRequire(resolve('package.json'));
function client(development=true, token: string|null=null){const code=ts.transpileModule(readFileSync(resolve('src/features/assistant/assistant-client.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const m={exports:{} as any};
 new Function('require','exports','module','__DEV__',code)((id:string)=>id==='expo-constants'?{default:{expoConfig:{hostUri:'localhost:8081'}}}:id==='./cloud-consent'?consent:id==='./cloud-auth'?{cloudAccessToken:async()=>token}:id.startsWith('./')?req(resolve('src/features/assistant',id.slice(2)+'.ts')):req(id),m.exports,m,development);return m.exports;}
test('cloud client: denied consent prevents network transmission and production refuses LAN fallback',async()=>{
 const previous=globalThis.fetch;let sent=0;globalThis.fetch=async()=>{sent++;throw Error('unexpected');};const url=process.env.EXPO_PUBLIC_AI_GATEWAY_URL;delete process.env.EXPO_PUBLIC_AI_GATEWAY_URL;
 try{await assert.rejects(client().requestAssistant('Help me prioritize my life',[],{},[],undefined,async()=>false),/Cloud AI is off/);assert.equal(sent,0);assert.throws(()=>client(false).gatewayUrl('192.168.1.2:8081'),/unavailable/);}finally{globalThis.fetch=previous;if(url===undefined)delete process.env.EXPO_PUBLIC_AI_GATEWAY_URL;else process.env.EXPO_PUBLIC_AI_GATEWAY_URL=url;}
});
test('cloud client: revocation while checking consent prevents even the first fetch',async()=>{
 const previous=globalThis.fetch;let sent=0;globalThis.fetch=async()=>{sent++;throw Error('unexpected');};
 try{await assert.rejects(client().requestAssistant('Help me prioritize my life',[],{},[],undefined,async()=>{await consent.setCloudConsent({runAsync:async()=>({changes:1})} as any,false);return true;}),/cancelled/);assert.equal(sent,0);}finally{globalThis.fetch=previous;}
});
test('cloud client: only minimal fields leave device; private fields and follow-up overrides survive update proposals',async()=>{
 const previous=globalThis.fetch;const task={id:'t',title:'Original',description:'PRIVATE',category:'Work',priority:'high',status:'active',dueAt:'2026-12-19T12:00:00Z',dueHasTime:true,revision:1};
 const reminder={id:'r',taskId:'t',offset:'due',customAt:null,recurrence:'daily',weekdays:[],followupMode:'gentle',followupIntervalMinutes:180};
 globalThis.fetch=async(_url,options)=>{const body=JSON.parse(options!.body as string);assert.equal(JSON.stringify(body).includes('PRIVATE'),false);assert.equal(body.tasks[0].reminder,undefined);assert.equal(body.tasks[0].priority,undefined);
 return new Response(JSON.stringify({type:'proposal',message:'Review',action:{type:'update_task',taskId:'t',task:{title:'New title',description:null,category:null,priority:'none',status:'active',dueAt:task.dueAt,dueHasTime:true},reminder:null}}));};
 try{const result=await client().requestAssistant('Help me improve the wording', [task],{t:reminder},[],undefined,async()=>true);assert.equal(result.action.task.description,'PRIVATE');assert.equal(result.action.task.priority,'high');assert.equal(result.action.reminder.followupMode,'gentle');}finally{globalThis.fetch=previous;}
});

test('authenticated cloud requests carry token and stable retry identity; HTTP cannot receive credentials',async()=>{
 const previous=globalThis.fetch;const old=process.env.EXPO_PUBLIC_AI_GATEWAY_URL;const requests:any[]=[];
 globalThis.fetch=async(_url,options)=>{requests.push(options);return new Response(JSON.stringify({type:'answer',message:'Review your priorities.'}));};
 try{
  process.env.EXPO_PUBLIC_AI_GATEWAY_URL='https://gateway.invalid/v1/assistant';
  await client(false,'fixture-token').requestAssistant('Help me prioritize my life',[],{},[],undefined,async()=>true,'cloud-conversation-1');
  assert.equal(requests[0].headers.Authorization,'Bearer fixture-token');assert.equal(requests[0].headers['Idempotency-Key'],'cloud-conversation-1');
  await assert.rejects(client(false,'fixture-token').requestAssistant('Help me prioritize my life',[],{},[],undefined,async()=>true),/retry identity/);
  process.env.EXPO_PUBLIC_AI_GATEWAY_URL='http://192.168.1.1:8787/v1/assistant';
  await assert.rejects(client(true,'fixture-token').requestAssistant('Help me prioritize my life',[],{},[],undefined,async()=>true,'cloud-conversation-1'),/Secure cloud/);
  assert.equal(requests.length,1);
 }finally{globalThis.fetch=previous;if(old===undefined)delete process.env.EXPO_PUBLIC_AI_GATEWAY_URL;else process.env.EXPO_PUBLIC_AI_GATEWAY_URL=old;}
});
