import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { sessionStorage } from './auth-storage';
const code=ts.transpileModule(readFileSync('src/features/assistant/cloud-auth.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture(native=true,development=false,secrets=new Map<string,string>()){
 const calls:any[]=[];let session:any={access_token:'fixture-access-token',user:{id:'fixture-user',email:'fixture@example.invalid'}};
 const fake={auth:{getSession:async()=>({data:{session},error:null}),signInWithOtp:async(v:any)=>{calls.push(['otp',v]);return {error:null};},verifyOtp:async(v:any)=>{calls.push(['verify',v]);return {error:null};},signOut:async(v:any)=>{calls.push(['out',v]);session=null;return {error:null};}}};
 const module={exports:{} as any};
 new Function('require','exports','module','__DEV__',code)((id:string)=>{
  if(id==='@supabase/supabase-js')return {createClient:(_url:string,_key:string,options:any)=>{calls.push(['client',options]);return fake;}};
  if(id==='expo-modules-core')return {requireOptionalNativeModule:()=>native?{}:null};
  if(id==='expo-secure-store')return {getItemAsync:async(k:string)=>secrets.get(k)??null,setItemAsync:async(k:string,v:string)=>{secrets.set(k,v);},deleteItemAsync:async(k:string)=>{secrets.delete(k);},WHEN_UNLOCKED_THIS_DEVICE_ONLY:1};
  if(id==='./auth-storage')return {sessionStorage};throw Error(id);
 },module.exports,module,development);
 return {api:module.exports,calls,secrets,replaceUser:(id:string)=>{session={access_token:'fixture-new-token',user:{id,email:'fixture@example.invalid'}};},clear:()=>{session=null;}};
}
async function configured(run:()=>Promise<void>){
 const keys=['EXPO_PUBLIC_SUPABASE_URL','EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY','EXPO_PUBLIC_AI_GATEWAY_URL'];const old=keys.map(k=>process.env[k]);
 process.env[keys[0]]='https://auth.example.invalid';process.env[keys[1]]='sb_publishable_fixture';process.env[keys[2]]='https://gateway.example.invalid/v1/assistant';
 try{await run();}finally{keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i];});}
}
test('cloud auth: uses existing verified accounts and secure storage, never automatic signup',async()=>configured(async()=>{
 const f=fixture();await f.api.sendCloudCode('fixture@example.invalid');await f.api.verifyCloudCode('fixture@example.invalid','123456');
 assert.equal(f.calls[0][1].auth.persistSession,true);assert.equal(f.calls[0][1].auth.detectSessionInUrl,false);
 assert.equal(f.calls[1][1].options.shouldCreateUser,false);assert.equal(f.calls[2][1].type,'email');
 assert.equal(await f.api.cloudAccessToken(),'fixture-access-token');f.clear();await assert.rejects(f.api.cloudAccessToken(),/Sign in/);
}));
test('cloud auth: unsupported native build fails without insecure storage fallback',async()=>configured(async()=>{
 const f=fixture(false);await assert.rejects(f.api.cloudAccessToken(),/updated LifePilot build/);assert.equal(f.calls.length,0);
}));
test('cloud auth: revocation is acknowledged before managed session sign-out',async()=>configured(async()=>{
 const old=globalThis.fetch;const f=fixture();let revoked=false;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://gateway.example.invalid/v1/session/revoke');assert.equal((options!.headers as any).Authorization,'Bearer fixture-access-token');assert.equal(f.calls.some(x=>x[0]==='out'),false);revoked=true;return new Response('{}');};
 try{await f.api.signOutCloud();assert.equal(revoked,true);assert.deepEqual(f.calls.at(-1),['out',{scope:'local'}]);}finally{globalThis.fetch=old;}
}));
test('cloud auth: offline sign-out does not falsely claim revocation or erase the retry credential',async()=>configured(async()=>{
 const old=globalThis.fetch;const f=fixture();globalThis.fetch=async()=>{throw Error('offline');};
 try{await assert.rejects(f.api.signOutCloud(),/reconnect and retry/);assert.equal(f.calls.some(x=>x[0]==='out'),false);}finally{globalThis.fetch=old;}
}));
test('cloud auth: refuses secret keys and HTTP auth endpoints',async()=>configured(async()=>{
 process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_secret_not_a_real_key';await assert.rejects(fixture().api.cloudAccessToken(),/not available/);
 process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture';process.env.EXPO_PUBLIC_SUPABASE_URL='http://auth.example.invalid';await assert.rejects(fixture().api.cloudAccessToken(),/not available/);
}));

test('cloud deletion persists receipt before confirmation, requires exact confirmation and signs out only after acknowledgement',async()=>configured(async()=>{
 const f=fixture(),old=globalThis.fetch,receipt='a'.repeat(64);let confirmed=false;
 globalThis.fetch=async(url,options)=>{
  if(String(url).endsWith('/prepare'))return Response.json({state:'prepared',receipt});
  assert.ok(f.secrets.size>0);assert.deepEqual(JSON.parse(String(options?.body)),{receipt,confirmation:'DELETE'});
  assert.equal(f.calls.some(x=>x[0]==='out'),false);confirmed=true;return Response.json({state:'pending'});
 };
 try{await f.api.prepareCloudDeletion();await assert.rejects(f.api.confirmCloudDeletion('delete'),/Type DELETE/);assert.equal(confirmed,false);
  assert.equal(await f.api.confirmCloudDeletion('DELETE'),'pending');assert.equal(confirmed,true);assert.equal(await f.api.cloudAccount(),null);assert.ok(f.secrets.size>0);
 }finally{globalThis.fetch=old;}
}));
test('lost deletion acknowledgement can be recovered after reload without auth; unrelated new session is preserved',async()=>configured(async()=>{
 const f=fixture(),old=globalThis.fetch,receipt='b'.repeat(64);
 try{
  globalThis.fetch=async()=>Response.json({state:'prepared',receipt});await f.api.prepareCloudDeletion();
  globalThis.fetch=async()=>{throw Error('offline');};await assert.rejects(f.api.confirmCloudDeletion('DELETE'));assert.equal(f.calls.some(x=>x[0]==='out'),false);
  const restart=fixture(true,false,f.secrets);
  globalThis.fetch=async(url,options)=>{assert.match(String(url),/deletion\/status$/);assert.equal((options?.headers as any).Authorization,undefined);return Response.json({state:'deleted'});};
  assert.equal(await restart.api.cloudDeletionStatus(),'deleted');assert.equal(await restart.api.cloudAccount(),null);
  restart.replaceUser('different-user');await restart.api.cloudDeletionStatus();assert.notEqual(await restart.api.cloudAccount(),null);
 }finally{globalThis.fetch=old;}
}));
test('deletion receipt cannot leak to a differently configured gateway',async()=>configured(async()=>{
 const f=fixture(),old=globalThis.fetch;
 try{globalThis.fetch=async()=>Response.json({state:'prepared',receipt:'c'.repeat(64)});await f.api.prepareCloudDeletion();
  process.env.EXPO_PUBLIC_AI_GATEWAY_URL='https://other.invalid';globalThis.fetch=async()=>{throw Error('must not call');};
  await assert.rejects(f.api.cloudDeletionStatus(),/different cloud configuration/);
 }finally{globalThis.fetch=old;}
}));
test('public registration is explicit; deletion code never creates an account',async()=>configured(async()=>{
 const prior=process.env.EXPO_PUBLIC_CLOUD_REGISTRATION;process.env.EXPO_PUBLIC_CLOUD_REGISTRATION='public';
 try{const f=fixture();await f.api.sendCloudCode('fixture@example.invalid');assert.equal(f.calls.at(-1)[1].options.shouldCreateUser,true);
  await f.api.sendCloudCode('fixture@example.invalid',true);assert.equal(f.calls.at(-1)[1].options.shouldCreateUser,false);
 }finally{if(prior===undefined)delete process.env.EXPO_PUBLIC_CLOUD_REGISTRATION;else process.env.EXPO_PUBLIC_CLOUD_REGISTRATION=prior;}
}));
