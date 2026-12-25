import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createGateway } from './server';
import { AdmissionError, type Admission } from './admission';
import { validateIdentity } from './auth';
import { databasePool } from './runtime';
const identity = { subject: randomUUID(), sessionId: randomUUID() };
const valid = { message: 'Help me plan', now: '2026-12-20T12:00:00Z', timezone: 'Asia/Kolkata', tasks: [], history: [] };
const environment = { NODE_ENV: 'production' as const, GATEWAY_ENABLED: 'true', AI_PROVIDER_URL: 'https://example.invalid/chat', AI_PROVIDER_API_KEY: 'test', AI_MODEL: 'test' };
const answer = () => new Response(JSON.stringify({ choices: [{ message: { content: '{"type":"answer","message":"Review your priorities."}' } }], usage: { prompt_tokens: 20, completion_tokens: 10 } }));
async function fixture(options: { provider?: typeof fetch; admission?: Partial<Admission>; deadlineMs?: number; authenticate?: () => Promise<typeof identity> } = {}) {
  const events: string[] = []; const outcomes: any[] = []; let calls = 0;
  const security = { authenticate: async (token: string) => { if (token !== 'fixture-token') throw new AdmissionError(401, 'sign_in_required'); return options.authenticate ? options.authenticate() : identity; },
    admission: { ready: async () => true, reserve: async () => { events.push('reserve'); }, dispatch: async () => { events.push('dispatch'); },
      settle: async (_i: unknown, _id: string, o: unknown) => { events.push('settle'); outcomes.push(o); }, revoke: async () => { events.push('revoke'); }, ...options.admission } satisfies Admission };
  const server = createGateway({ environment, security, deadlineMs: options.deadlineMs ?? 2000,
    fetch: async (...args) => { calls++; events.push('provider'); return options.provider ? options.provider(...args) : answer(); } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { events, outcomes, calls: () => calls, origin,
    post: (headers: Record<string, string> = {}, path = '/v1/assistant', body = valid) => fetch(origin + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fixture-token', 'Idempotency-Key': 'request-0001', ...headers }, body: JSON.stringify(body) }),
    close: () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }) };
}
test('authenticated identity validates issuer, audience, session, verified user and expiry', () => {
  const now = Date.now(); const claims = { sub: identity.subject, session_id: identity.sessionId, iss: 'https://auth.invalid/auth/v1', aud: 'authenticated', iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 3600 };
  const user = { id: identity.subject, email_confirmed_at: new Date(now).toISOString() };
  assert.deepEqual(validateIdentity(claims, user, claims.iss, now), identity);
  for (const patch of [{ exp: 0 }, { iss: 'https://elsewhere.invalid' }, { aud: 'anon' }, { sub: randomUUID() }, { session_id: 'missing' }, { is_anonymous: true }, { exp: claims.exp + 1 }, { iat: claims.exp + 10 }]) assert.throws(() => validateIdentity({ ...claims, ...patch }, user, claims.iss, now), /sign_in_required/);
  assert.throws(() => validateIdentity(claims, { id: user.id }, claims.iss, now), /sign_in_required/);
});
test('missing/invalid authentication and request identity never call provider or reserve budget', async () => {
  const f = await fixture(); try {
    assert.equal((await f.post({ Authorization: '' })).status, 401);
    assert.equal((await f.post({ Authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await f.post({ 'Idempotency-Key': '' })).status, 400);
    assert.equal(f.calls(), 0); assert.deepEqual(f.events, []);
  } finally { await f.close(); }
});
test('auth outage, quota denial and duplicate retry never reach provider', async () => {
  for (const error of [new AdmissionError(429, 'cloud_allowance_exhausted'), new AdmissionError(503, 'cloud_budget_exhausted'), new AdmissionError(409, 'request_already_attempted')]) {
    const f = await fixture({ admission: { reserve: async () => { throw error; } } });
    try { assert.equal((await f.post()).status, error.status); assert.equal(f.calls(), 0); } finally { await f.close(); }
  }
  const f = await fixture({ authenticate: async () => { throw new AdmissionError(503, 'authentication_unavailable'); } });
  try { assert.equal((await f.post()).status, 503); assert.equal(f.calls(), 0); } finally { await f.close(); }
});
test('production success requires admission, dispatch and durable settlement before reply', async () => {
  const f = await fixture(); try {
    assert.equal((await f.post()).status, 200); assert.deepEqual(f.events, ['reserve', 'dispatch', 'provider', 'settle']);
    assert.deepEqual(f.outcomes[0], { dispatched: true, providerComplete: true, usage: { prompt_tokens: 20, completion_tokens: 10 } });
  } finally { await f.close(); }
});
test('revocation after reserve cancels undispatched work; SQL failure cannot pretend success', async () => {
  const f = await fixture({ admission: { dispatch: async () => { throw new AdmissionError(401, 'session_revoked'); } } });
  try { assert.equal((await f.post()).status, 401); assert.equal(f.calls(), 0); assert.equal(f.outcomes[0].dispatched, false); } finally { await f.close(); }
  const failed = await fixture({ admission: { settle: async () => { throw Error('DATABASE_PASSWORD must not appear'); } } });
  try { const response = await failed.post(); assert.equal(response.status, 502); assert.ok(!(await response.text()).includes('PASSWORD')); } finally { await failed.close(); }
});
test('provider rejection and malformed result are accounted without leaking raw data', async () => {
  for (const provider of [async () => new Response('SECRET', { status: 500 }), async () => new Response('{"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":10}}')]) {
    const f = await fixture({ provider }); try { const response = await f.post(); assert.equal(response.status, 502); assert.ok(!(await response.text()).includes('SECRET')); assert.equal(f.outcomes[0].providerComplete, true); } finally { await f.close(); }
  }
});
test('timeout cancels supported fetch without refunding potentially incurred provider charges', async () => {
  const f = await fixture({ deadlineMs: 30, provider: async (_url, options) => new Promise((_resolve, reject) => options!.signal!.addEventListener('abort', () => reject(Error('aborted')), { once: true })) });
  try { assert.equal((await f.post()).status, 504); await new Promise(resolve => setTimeout(resolve, 15)); assert.equal(f.outcomes[0].dispatched, true); assert.equal(f.outcomes[0].providerComplete, false); } finally { await f.close(); }
});
test('caller timeout does not settle or release an unresolved operation; delayed success settles once', async () => {
  let finish!: (response: Response) => void;
  const f = await fixture({ deadlineMs: 30, provider: async () => new Promise(resolve => { finish = resolve; }) });
  try {
    assert.equal((await f.post()).status, 504); assert.equal(f.outcomes.length, 0);
    finish(answer()); await new Promise(resolve => setTimeout(resolve, 30)); assert.equal(f.outcomes.length, 1); assert.equal(f.outcomes[0].providerComplete, true);
  } finally { await f.close(); }
});
test('revocation does not require spending allowance and readiness checks durable policy', async () => {
  const f = await fixture({ admission: { ready: async () => false, reserve: async () => { throw Error('Must not reserve'); } } });
  try { assert.equal((await f.post({}, '/v1/session/revoke')).status, 200); assert.deepEqual(f.events, ['revoke']); assert.equal((await fetch(f.origin + '/ready')).status, 503); assert.equal((await fetch(f.origin + '/health')).status, 200); } finally { await f.close(); }
});
test('PostgreSQL TLS cannot be disabled by URL parameters', async () => {
  const pool = databasePool({ NODE_ENV: 'production', DATABASE_URL: 'postgres://user:placeholder@db.invalid/database?sslmode=no-verify&sslcert=unsafe' });
  try { assert.deepEqual(pool.options.ssl, { rejectUnauthorized: true }); assert.ok(!pool.options.connectionString?.includes('sslmode')); } finally { await pool.end(); }
});

test('deletion HTTP routes require auth and exact confirmation; receipt status exposes no identity',async()=>{
 const events:string[]=[];const receipt='a'.repeat(64);
 const server=createGateway({environment,security:{authenticate:async(token)=>{if(token!=='fixture-token')throw new AdmissionError(401,'sign_in_required');return identity;},
 admission:{ready:async()=>false,reserve:async()=>{throw Error('must not spend');},dispatch:async()=>{},settle:async()=>{},revoke:async()=>{}},
 accounts:{prepare:async()=>{events.push('prepare');return {receipt,state:'prepared'};},confirm:async(i,r)=>{assert.equal(i.subject,identity.subject);assert.equal(r,receipt);events.push('confirm');return {state:'pending'};},status:async r=>{assert.equal(r,receipt);return {state:'deleted'};}}}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
 const post=(action:string,body:unknown,token='fixture-token')=>fetch(origin+'/v1/account/deletion/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 try{
  assert.equal((await post('prepare',{},'')).status,401);
  assert.equal((await post('prepare',{subject:randomUUID()})).status,400);
  assert.equal((await post('prepare',{})).status,200);
  assert.equal((await post('confirm',{receipt,confirmation:'delete'})).status,400);
  assert.equal((await post('confirm',{receipt,confirmation:'DELETE',subject:randomUUID()})).status,400);
  assert.equal((await post('confirm',{receipt,confirmation:'DELETE'})).status,200);
  const status=await post('status',{receipt},'');assert.deepEqual(await status.json(),{state:'deleted'});
  assert.equal((await post('status',{receipt:'short'},'')).status,400);assert.deepEqual(events,['prepare','confirm']);
 }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
