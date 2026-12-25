import {test} from 'node:test';import assert from 'node:assert/strict';
import {budgetIdentity,requireFreshConfirmation} from './accounts';
import {validateIdentity} from './auth';
import {randomUUID} from 'node:crypto';
import {deleteManagedUser} from './account-worker';
test('deletion requires recent OTP evidence, not a refreshed access token',()=>{
 const now=Date.now(),seconds=Math.floor(now/1000),sub=randomUUID();
 const claims={sub,session_id:randomUUID(),iss:'https://auth.invalid/auth/v1',aud:'authenticated',iat:seconds,exp:seconds+3600,amr:[{method:'otp',timestamp:seconds-600},{method:'token_refresh',timestamp:seconds}]};
 const user={id:sub,email:'fixture@example.invalid',email_confirmed_at:new Date(now).toISOString()};
 const stale=validateIdentity(claims,user,claims.iss,now);assert.throws(()=>requireFreshConfirmation(stale,now),/fresh_email/);
 const fresh=validateIdentity({...claims,amr:[{method:'otp',timestamp:seconds}]},user,claims.iss,now);assert.doesNotThrow(()=>requireFreshConfirmation(fresh,now));
 assert.throws(()=>requireFreshConfirmation({...fresh,authenticatedAt:seconds+100},now),/fresh_email/);
});
test('stable keyed budget identity groups common recreation aliases without storing email',()=>{
 const secret='a'.repeat(64);assert.equal(budgetIdentity('First.Last+trial@googlemail.com',secret),budgetIdentity('firstlast@gmail.com',secret));
 assert.equal(budgetIdentity('Person+trial@example.invalid',secret),budgetIdentity('person@example.invalid',secret));
 assert.notEqual(budgetIdentity('other@example.invalid',secret),budgetIdentity('person@example.invalid',secret));
 assert.throws(()=>budgetIdentity('x@example.invalid','weak'),/protected/);
});
test('Auth worker uses hard deletion, treats only explicit not-found as already deleted, and hides failures',async()=>{
 const original=globalThis.fetch;const subject=randomUUID();let calls=0;
 try{
  globalThis.fetch=async(input,options)=>{assert.match(String(input),new RegExp('/auth/v1/admin/users/'+subject));if(options?.method==='GET')return new Response(JSON.stringify({id:subject}),{status:200,headers:{'Content-Type':'application/json'}});assert.equal(options?.method,'DELETE');assert.equal(JSON.parse(String(options?.body)).should_soft_delete,false);calls++;return new Response('{}',{status:200});};
  await deleteManagedUser('https://auth.invalid','sb_secret_fixture',subject);assert.equal(calls,1);
  globalThis.fetch=async()=>new Response(JSON.stringify({error_code:'user_not_found',message:'not found'}),{status:404,headers:{'Content-Type':'application/json'}});
  await deleteManagedUser('https://auth.invalid','sb_secret_fixture',subject);
  globalThis.fetch=async()=>new Response('private provider detail',{status:500});
  await assert.rejects(deleteManagedUser('https://auth.invalid','sb_secret_fixture',subject),/unconfirmed/);
 }finally{globalThis.fetch=original;}
});
