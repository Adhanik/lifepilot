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
  let index = 0;
  async function fixture(overrides: Record<string, number> = {}) {
    const database = `security_${++index}`; await admin.query(`CREATE DATABASE ${database}`);
    const options = { host: '127.0.0.1', port, user: 'postgres', password, database, max: 4 };
    const pool = new Pool(options), other = new Pool(options);
    await pool.query(await readFile('backend/migrations/001_gateway.sql', 'utf8'));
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
    await t.test('least-privilege runtime role works, cannot enroll users or change quotas; migration is additive', async () => {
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
