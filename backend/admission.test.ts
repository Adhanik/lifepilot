import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import { PostgresAdmission, cost, MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS } from './admission';
import { PostgresAccounts,budgetIdentity } from './accounts';
import { launchPolicy, applyLaunchPolicy } from './launch-policy';

// Real, isolated cluster; never uses DATABASE_URL or an existing application database.
// Persistent scratch is retained on disk; no OS users/services or user data are modified.
test('PostgreSQL admission: atomic durable security controls', { timeout: 90000 }, async t => {
  const listener = createServer(); await new Promise<void>(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = (listener.address() as { port: number }).port; await new Promise<void>(resolve => listener.close(() => resolve()));
  const directory = await mkdtemp(join(tmpdir(), 'lifepilot-gateway-tests-'));
  const password = randomUUID();
  const postgres = new EmbeddedPostgres({ databaseDir: directory, user: 'postgres', password, port,
    persistent: true, createPostgresUser: false, autoRehydrateSymlinks: true,
    postgresFlags: ['-h', '127.0.0.1'], onLog: () => {}, onError: () => {} });
  await postgres.initialise(); await postgres.start();
  const admin = postgres.getPgClient(); await admin.connect();
  await admin.query(`CREATE ROLE lifepilot_gateway_runtime LOGIN PASSWORD '${password}'`);
  await admin.query(`CREATE ROLE lifepilot_account_worker LOGIN PASSWORD '${password}'`);
  let index = 0;
  async function fixture(overrides: Record<string, number> = {}) {
    const database = `security_${++index}`; await admin.query(`CREATE DATABASE ${database}`);
    const options = { host: '127.0.0.1', port, user: 'postgres', password, database, max: 4 };
    const pool = new Pool(options), other = new Pool(options);
    await pool.query(await readFile('backend/migrations/001_gateway.sql', 'utf8'));
    await pool.query(await readFile('backend/migrations/002_account_lifecycle.sql', 'utf8'));
    assert.equal(await new PostgresAdmission(pool).ready(), false);
    await pool.query(`UPDATE lifepilot_gateway.policy SET enabled=true,user_daily_requests=100,user_daily_micros=100000000,global_daily_micros=100000000,global_monthly_micros=100000000,user_concurrency=2,global_concurrency=3,input_micros_per_million=1000000,output_micros_per_million=1000000`);
    for (const [column, value] of Object.entries(overrides)) {
      assert.match(column, /^[a-z_]+$/); await pool.query(`UPDATE lifepilot_gateway.policy SET ${column}=$1`, [value]);
    }
    const identity = { subject: randomUUID(), sessionId: randomUUID() };
    const second = { subject: randomUUID(), sessionId: randomUUID() };
    await pool.query('INSERT INTO lifepilot_gateway.principals(subject,enabled) VALUES($1,true),($2,true)', [identity.subject, second.subject]);
    return { pool, other, options, identity, second, admission: new PostgresAdmission(pool), replica: new PostgresAdmission(other),
      close: async () => { await pool.end(); await other.end(); },
      row: async (id: string) => (await pool.query('SELECT * FROM lifepilot_gateway.requests WHERE request_id=$1', [id])).rows[0] };
  }
  const fingerprint = 'a'.repeat(64);
  try {
    await t.test('account deletion: fresh confirmation, immediate revocation, retry worker and recreated budgets',async()=>{
      const f=await fixture({user_daily_requests:1});try{
        const accounts=new PostgresAccounts(f.pool,'a'.repeat(64));
        const i=accounts.identity({...f.identity,email:'delete.fixture@example.invalid',authenticatedAt:Date.now()/1000});
        await assert.rejects(accounts.prepare({...i,authenticatedAt:Date.now()/1000-301}),/fresh_email/);
        await f.admission.reserve(i,'delete-used-01',fingerprint);await f.admission.dispatch(i,'delete-used-01');
        await f.admission.settle(i,'delete-used-01',{dispatched:true,providerComplete:true,usage:{prompt_tokens:10,completion_tokens:10}});
        const original=await f.row('delete-used-01');const prepared=await accounts.prepare(i);
        assert.equal(prepared.state,'prepared');assert.equal((await accounts.prepare(i)).receipt,prepared.receipt);
        await assert.rejects(accounts.confirm({...i,subject:f.second.subject},prepared.receipt),/confirmation_required/);
        assert.equal((await accounts.confirm(i,prepared.receipt)).state,'pending');
        assert.equal((await accounts.confirm(i,prepared.receipt)).state,'pending');
        await assert.rejects(f.admission.reserve(i,'delete-used-02',fingerprint),/account_deleted/);
        // Even an accidental principal re-enable cannot bypass the deletion tombstone.
        await f.pool.query('UPDATE lifepilot_gateway.principals SET enabled=true WHERE subject=$1',[i.subject]);
        await assert.rejects(f.admission.reserve(i,'delete-used-02',fingerprint),/account_deleted/);
        await assert.rejects(accounts.processOne(async()=>{throw Error('fake Auth failure');}),/deferred/);
        assert.equal((await accounts.status(prepared.receipt)).state,'pending');
        await f.pool.query("UPDATE lifepilot_gateway.account_deletions SET retry_at=clock_timestamp()-interval '1 second'");
        let calls=0;const restarted=new PostgresAccounts(f.other,'a'.repeat(64));
        assert.equal(await restarted.processOne(async(subject)=>{assert.equal(subject,i.subject);calls++;}),true);
        assert.equal(await accounts.processOne(async()=>{calls++;}),false);assert.equal(calls,1);
        assert.equal((await accounts.status(prepared.receipt)).state,'deleted');
        const scrubbed=(await f.pool.query('SELECT * FROM lifepilot_gateway.requests WHERE subject=$1',[i.subject])).rows[0];
        assert.equal(scrubbed.charged_micros,original.charged_micros);assert.equal(scrubbed.reserved_at.toISOString(),original.reserved_at.toISOString());
        assert.equal(scrubbed.fingerprint,'0'.repeat(64));assert.equal(scrubbed.privacy_scrubbed,true);
        assert.notEqual(scrubbed.session_id,i.sessionId);assert.notEqual(scrubbed.request_id,original.request_id);
        const recreated=accounts.identity({...f.second,email:'delete.fixture+new@example.invalid',authenticatedAt:Date.now()/1000});
        await assert.rejects(f.admission.reserve(recreated,'recreated-01',fingerprint),/allowance_exhausted/);
        assert.equal((await f.pool.query('SELECT sum(charged_micros) AS cost FROM lifepilot_gateway.requests')).rows[0].cost,original.charged_micros);
        await accounts.maintain();assert.equal((await f.pool.query('SELECT count(*) FROM lifepilot_gateway.requests')).rows[0].count,'1');
      }finally{await f.close();}
    });
    await t.test('deletion preserves unresolved work and other accounts, blocks reserve-to-dispatch races',async()=>{
      const f=await fixture();try{
        const accounts=new PostgresAccounts(f.pool,'b'.repeat(64));const i=accounts.identity({...f.identity,email:'live@example.invalid',authenticatedAt:Date.now()/1000});
        await f.admission.reserve(i,'live-request1',fingerprint);await f.admission.dispatch(i,'live-request1');
        await f.admission.reserve(i,'reserved-only',fingerprint);
        await f.admission.reserve(f.second,'other-request',fingerprint);const other=await f.row('other-request');
        const p=await accounts.prepare(i);await accounts.confirm(i,p.receipt);
        assert.equal((await f.row('reserved-only')).state,'cancelled');
        await assert.rejects(f.admission.dispatch(i,'reserved-only'),/account_deleted/);
        let finish!:()=>void;const work=accounts.processOne(()=>new Promise<void>(r=>{finish=r;}));
        while(!finish)await new Promise(r=>setTimeout(r,5));
        assert.equal(await new PostgresAccounts(f.other,'b'.repeat(64)).processOne(async()=>{throw Error('duplicate');}),false);
        finish();await work;
        assert.equal((await f.row('live-request1')).state,'dispatched');assert.equal((await f.row('live-request1')).privacy_scrubbed,false);
        await f.admission.settle(i,'live-request1',{dispatched:true,providerComplete:false});
        await accounts.maintain();assert.equal((await f.row('live-request1')).state,'uncertain');
        assert.deepEqual(await f.row('other-request'),other);
        // Deleted accounts retain unresolved billing past normal retention; settled rows expire safely.
        await f.pool.query("UPDATE lifepilot_gateway.account_deletions SET deleted_at=clock_timestamp()-interval '91 days'");
        await f.pool.query("UPDATE lifepilot_gateway.requests SET reserved_at=clock_timestamp()-interval '91 days',settled_at=clock_timestamp()-interval '91 days' WHERE subject=$1",[i.subject]);
        await accounts.maintain();assert.ok(await f.row('live-request1'));
        assert.equal((await f.pool.query('SELECT count(*) FROM lifepilot_gateway.requests WHERE subject=$1',[i.subject])).rows[0].count,'1');
        assert.equal((await accounts.status(p.receipt)).state,'deleted');
      }finally{await f.close();}
    });
    await t.test('deletion works with restricted runtime; expired worker lease and lost Auth acknowledgement recover',async()=>{
      const f=await fixture();const runtime=new Pool({...f.options,user:'lifepilot_gateway_runtime'});const workerPool=new Pool({...f.options,user:'lifepilot_account_worker'});
      try{
        await f.pool.query(await readFile('backend/grants.sql','utf8'));
        const accounts=new PostgresAccounts(runtime,'d'.repeat(64));const i=accounts.identity({...f.identity,email:'old@example.invalid',authenticatedAt:Date.now()/1000});
        await new PostgresAdmission(runtime).reserve(i,'restricted01',fingerprint);
        const changed={...i,email:'changed@example.invalid'};const p=await accounts.prepare(changed);
        assert.equal((await accounts.confirm(changed,p.receipt)).state,'pending');
        await assert.rejects(runtime.query("UPDATE lifepilot_gateway.account_deletions SET state='deleted',deleted_at=clock_timestamp()"),/permission denied/);
        await assert.rejects(runtime.query('UPDATE lifepilot_gateway.policy SET public_registration=true'),/permission denied/);
        await f.pool.query("UPDATE lifepilot_gateway.account_deletions SET lease_until=clock_timestamp()+interval '2 minutes',claim=$1",[randomUUID()]);
        await f.pool.query(await readFile('backend/account-worker-grants.sql','utf8'));
        const worker=new PostgresAccounts(workerPool,'d'.repeat(64));assert.equal(await worker.processOne(async()=>{}),false);
        await f.pool.query("UPDATE lifepilot_gateway.account_deletions SET lease_until=clock_timestamp()-interval '1 second'");
        assert.equal(await worker.processOne(async()=>{/* Auth already absent after a lost acknowledgement */}),true);
        assert.equal((await accounts.status(p.receipt)).state,'deleted');
        await assert.rejects(workerPool.query('UPDATE lifepilot_gateway.policy SET enabled=true'),/permission denied/);
        assert.equal((await f.pool.query('SELECT budget_key FROM lifepilot_gateway.principals WHERE subject=$1',[i.subject])).rows[0].budget_key,i.budgetKey);
      }finally{await workerPool.end();await runtime.end();await f.close();}
    });
    await t.test('public enrollment is disabled by default and bounded durably across replicas',async()=>{
      const f=await fixture();try{
        const accounts=new PostgresAccounts(f.pool,'c'.repeat(64));const i=accounts.identity({subject:randomUUID(),sessionId:randomUUID(),email:'new@example.invalid'});
        await assert.rejects(f.admission.reserve(i,'enroll-0001',fingerprint),/access_unavailable/);
        await f.pool.query('UPDATE lifepilot_gateway.policy SET public_registration=true,registration_daily_limit=1');
        await f.admission.reserve(i,'enroll-0001',fingerprint);
        const second=accounts.identity({subject:randomUUID(),sessionId:randomUUID(),email:'new2@example.invalid'});
        await assert.rejects(f.replica.reserve(second,'enroll-0002',fingerprint),/registration_busy/);
        await f.pool.query("UPDATE lifepilot_gateway.policy SET registration_last_at=clock_timestamp()-interval '2 minutes'");
        await assert.rejects(f.replica.reserve(second,'enroll-0002',fingerprint),/registration_busy/);
        await f.pool.query("UPDATE lifepilot_gateway.policy SET registration_day=(clock_timestamp() AT TIME ZONE 'UTC')::date-1");
        await f.replica.reserve(second,'enroll-0002',fingerprint);
      }finally{await f.close();}
    });
    await t.test('launch configuration preserves usage, stays disabled, and enforces five requests', async () => {
      const f=await fixture();try {
        await f.admission.reserve(f.identity,'retained1',fingerprint);
        await f.admission.settle(f.identity,'retained1',{dispatched:false,providerComplete:false});
        const before=await f.row('retained1');
        const policy=launchPolicy(JSON.parse(await readFile('backend/config/launch.json','utf8')),'production',{input:'1000000',output:'1000000'});
        await applyLaunchPolicy(f.pool,policy);assert.equal(await f.admission.ready(),false);assert.deepEqual(await f.row('retained1'),before);
        // Test fixture only: explicit enablement is never part of the operator preparation command.
        await f.pool.query('UPDATE lifepilot_gateway.policy SET enabled=true');
        for(let i=2;i<=5;i++){
          const id='request0'+i;await f.admission.reserve(f.identity,id,fingerprint);await f.admission.dispatch(f.identity,id);
          await f.admission.settle(f.identity,id,{dispatched:true,providerComplete:true,usage:{prompt_tokens:10,completion_tokens:10}});
        }
        await assert.rejects(f.replica.reserve(f.identity,'request06',fingerprint),/cloud_allowance_exhausted/);
        await applyLaunchPolicy(f.pool,policy);
        assert.equal((await f.pool.query('SELECT count(*) FROM lifepilot_gateway.requests')).rows[0].count,'5');
      } finally {await f.close();}
    });
    await t.test('unknown principals and revoked sessions cannot reserve; revocation survives a new connection', async () => {
      const f = await fixture(); try {
        await assert.rejects(f.admission.reserve({ ...f.identity, subject: randomUUID() }, 'request01', fingerprint), /cloud_access_unavailable/);
        await f.admission.revoke(f.identity);
        await assert.rejects(f.replica.reserve(f.identity, 'request01', fingerprint), /session_revoked/);
        const futureUser = { subject: randomUUID(), sessionId: randomUUID() };
        await f.admission.revoke(futureUser);
        await f.pool.query('INSERT INTO lifepilot_gateway.principals(subject,enabled) VALUES($1,true)',[futureUser.subject]);
        await assert.rejects(f.replica.reserve(futureUser, 'request03', fingerprint), /session_revoked/);
        assert.equal((await f.pool.query('SELECT count(*) FROM lifepilot_gateway.requests')).rows[0].count, '0');
      } finally { await f.close(); }
    });
    await t.test('two replicas cannot exceed concurrency; duplicate retries cannot spend twice', async () => {
      const f = await fixture({ user_concurrency: 1 }); try {
        const results = await Promise.allSettled([f.admission.reserve(f.identity, 'request01', fingerprint), f.replica.reserve(f.identity, 'request02', fingerprint)]);
        assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
        const id = (await f.row('request01')) ? 'request01' : 'request02';
        await assert.rejects(f.replica.reserve(f.identity, id, fingerprint), /request_already_attempted/);
        await assert.rejects(f.replica.reserve(f.identity, id, 'b'.repeat(64)), /request_id_conflict/);
      } finally { await f.close(); }
    });
    await t.test('atomic global budget across users and replicas; user daily and monthly budgets', async () => {
      const reservation = Number(cost(MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS, 1000000n, 1000000n));
      for (const cap of ['global_daily_micros', 'global_monthly_micros']) {
        const f = await fixture({ [cap]: reservation }); try {
          const result = await Promise.allSettled([f.admission.reserve(f.identity, 'request01', fingerprint), f.replica.reserve(f.second, 'request02', fingerprint)]);
          assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
          assert.match(String((result.find(r => r.status === 'rejected') as PromiseRejectedResult).reason), /cloud_budget_exhausted/);
        } finally { await f.close(); }
      }
      const f = await fixture({ user_daily_micros: reservation - 1 }); try { await assert.rejects(f.admission.reserve(f.identity, 'request01', fingerprint), /cloud_allowance_exhausted/); } finally { await f.close(); }
    });
    await t.test('settlement is idempotent and counts actual usage; daily request count cannot be refunded', async () => {
      const f = await fixture({ user_daily_requests: 1 }); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint); await f.admission.dispatch(f.identity, 'request01');
        await f.admission.settle(f.identity, 'request01', { dispatched: true, providerComplete: true, usage: { prompt_tokens: 100, completion_tokens: 20 } });
        await f.replica.settle(f.identity, 'request01', { dispatched: false, providerComplete: false });
        assert.equal((await f.row('request01')).charged_micros, '120');
        await assert.rejects(f.admission.reserve(f.identity, 'request02', fingerprint), /cloud_allowance_exhausted/);
      } finally { await f.close(); }
    });
    await t.test('provider uncertainty retains full cost and concurrency even after lease expiry and process restart', async () => {
      const f = await fixture({ user_concurrency: 1 }); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint); await f.admission.dispatch(f.identity, 'request01');
        await f.admission.settle(f.identity, 'request01', { dispatched: true, providerComplete: false });
        await f.pool.query("UPDATE lifepilot_gateway.requests SET lease_until=clock_timestamp()-interval '1 day'");
        const row = await f.row('request01'); assert.equal(row.state, 'uncertain'); assert.equal(row.charged_micros, row.reserved_micros);
        await assert.rejects(f.replica.reserve(f.identity, 'request02', fingerprint), /cloud_busy/);
      } finally { await f.close(); }
    });
    await t.test('undispatched cancellation refunds cost but preserves retry identity', async () => {
      const f = await fixture(); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint);
        await f.admission.settle(f.identity, 'request01', { dispatched: false, providerComplete: false });
        assert.equal((await f.row('request01')).charged_micros, '0');
        await assert.rejects(f.replica.reserve(f.identity, 'request01', fingerprint), /request_already_attempted/);
      } finally { await f.close(); }
    });
    await t.test('revocation between reservation and dispatch prevents a provider call', async () => {
      const f = await fixture(); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint); await f.replica.revoke(f.identity);
        await assert.rejects(f.admission.dispatch(f.identity, 'request01'), /session_revoked/);
      } finally { await f.close(); }
    });
    await t.test('unresolved prior-day reservations consume current UTC day and month budgets', async () => {
      const f = await fixture({ user_daily_requests: 1 }); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint); await f.admission.dispatch(f.identity, 'request01');
        await f.pool.query("UPDATE lifepilot_gateway.requests SET reserved_at=clock_timestamp()-interval '40 days',lease_until=clock_timestamp()-interval '39 days'");
        await assert.rejects(f.replica.reserve(f.identity, 'request02', fingerprint), /cloud_allowance_exhausted/);
        await f.admission.settle(f.identity, 'request01', { dispatched: true, providerComplete: true, usage: { prompt_tokens: 1, completion_tokens: 1 } });
        await assert.rejects(f.replica.reserve(f.identity, 'request02', fingerprint), /cloud_allowance_exhausted/);
      } finally { await f.close(); }
    });
    await t.test('prior-day settled work leaves today allowance intact; lowering limits fails closed', async () => {
      const f = await fixture({ user_daily_requests: 1 }); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint);
        await f.admission.settle(f.identity, 'request01', { dispatched: false, providerComplete: false });
        await f.pool.query("UPDATE lifepilot_gateway.requests SET reserved_at=clock_timestamp()-interval '2 days',settled_at=clock_timestamp()-interval '2 days'");
        await f.replica.reserve(f.identity, 'request02', fingerprint);
        await f.pool.query('UPDATE lifepilot_gateway.policy SET global_daily_micros=1');
        await assert.rejects(f.admission.reserve(f.second, 'request03', fingerprint), /cloud_budget_exhausted/);
      } finally { await f.close(); }
    });
    await t.test('unmetered completion retains reservation; invalid usage cannot refund it', async () => {
      const f = await fixture(); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint); await f.admission.dispatch(f.identity, 'request01');
        await f.admission.settle(f.identity, 'request01', { dispatched: true, providerComplete: true, usage: { prompt_tokens: -1, completion_tokens: 0 } });
        const row = await f.row('request01'); assert.equal(row.state, 'completed_unmetered'); assert.equal(row.charged_micros, row.reserved_micros);
      } finally { await f.close(); }
    });
    await t.test('least-privilege runtime role works, cannot change budget amounts or delete accounting; migration is additive', async () => {
      const f = await fixture(); const runtime = new Pool({ ...f.options, user: 'lifepilot_gateway_runtime' });
      try {
        await f.pool.query(await readFile('backend/grants.sql', 'utf8'));
        const restricted = new PostgresAdmission(runtime);
        await restricted.reserve(f.identity, 'request01', fingerprint); await restricted.dispatch(f.identity, 'request01');
        await restricted.settle(f.identity, 'request01', { dispatched: true, providerComplete: true, usage: { prompt_tokens: 2, completion_tokens: 1 } });
        await restricted.revoke(f.identity);
        await assert.rejects(runtime.query('UPDATE lifepilot_gateway.policy SET user_daily_requests=10000'), /permission denied/);
        await assert.rejects(runtime.query('DELETE FROM lifepilot_gateway.requests'), /permission denied/);
        const before = await f.row('request01');
        await f.pool.query(await readFile('backend/migrations/001_gateway.sql', 'utf8'));
        assert.deepEqual(await f.row('request01'), before);
        await assert.rejects(restricted.reserve(f.identity, 'request02', fingerprint), /session_revoked/);
      } finally { await runtime.end(); await f.close(); }
    });
    await t.test('global concurrency is shared across users; reconnecting gateway retains paid request identities', async () => {
      const f = await fixture({ global_concurrency: 1 });
      await f.admission.reserve(f.identity, 'request01', fingerprint); await f.admission.dispatch(f.identity, 'request01');
      await assert.rejects(f.replica.reserve(f.second, 'request02', fingerprint), /cloud_busy/);
      await f.close();
      const restarted = new Pool(f.options); const admission = new PostgresAdmission(restarted);
      try {
        await assert.rejects(admission.reserve(f.identity, 'request01', fingerprint), /request_already_attempted/);
        await admission.settle(f.identity, 'request01', { dispatched: true, providerComplete: true, usage: { prompt_tokens: 1, completion_tokens: 1 } });
        await assert.rejects(admission.reserve(f.identity, 'request01', fingerprint), /request_already_attempted/);
        await admission.reserve(f.second, 'request02', fingerprint);
      } finally { await restarted.end(); }
    });
    await t.test('unexpected usage trips durable kill switch and never undercharges', async () => {
      const f = await fixture(); try {
        await f.admission.reserve(f.identity, 'request01', fingerprint); await f.admission.dispatch(f.identity, 'request01');
        await f.admission.settle(f.identity, 'request01', { dispatched: true, providerComplete: true, usage: { prompt_tokens: 40000, completion_tokens: 1 } });
        assert.equal((await f.row('request01')).charged_micros, '40001'); assert.equal(await f.replica.ready(), false);
        await assert.rejects(f.replica.reserve(f.second, 'request02', fingerprint), /cloud_disabled/);
      } finally { await f.close(); }
    });
  } finally { await admin.end(); await postgres.stop(); }
});
