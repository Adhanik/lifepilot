import type { Pool } from 'pg';
import { z } from 'zod';
import { cost, MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS } from './admission';
const micros = z.string().regex(/^[1-9][0-9]{0,12}$/).transform(BigInt);
const configSchema = z.object({
 monthlyCeilingMicros: micros, safetyMarginBasisPoints: z.number().int().min(1).max(5000),
 stagingMonthlyMicros: micros, requestsPerUserPerUtcDay: z.literal(5),
 productionDailyMicros: micros, stagingDailyMicros: micros,
 userConcurrency: z.number().int().min(1).max(20), globalConcurrency: z.number().int().min(1).max(100),
 reservationTtlSeconds: z.number().int().min(30).max(900),
}).strict();
export type LaunchPolicy = ReturnType<typeof launchPolicy>;
export function launchPolicy(config: unknown, environment: 'staging'|'production', prices: { input: string; output: string }) {
 if (!['staging','production'].includes(environment)) throw Error('Explicit staging or production environment required');
 const c = configSchema.parse(config);
 const input = micros.parse(prices.input), output = micros.parse(prices.output);
 const total = c.monthlyCeilingMicros * BigInt(10000-c.safetyMarginBasisPoints) / 10000n;
 const production = total-c.stagingMonthlyMicros;
 if (production <= 0n || c.globalConcurrency<c.userConcurrency) throw Error('Invalid launch budget/concurrency allocation');
 const monthly = environment==='production' ? production : c.stagingMonthlyMicros;
 const daily = environment==='production' ? c.productionDailyMicros : c.stagingDailyMicros;
 const reservation = cost(MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS, input, output);
 if (daily>monthly || reservation>daily) throw Error('Approved prices do not fit this environment budget');
 return { enabled:false as const, user_daily_requests:5, user_daily_micros:(reservation*5n).toString(),
  global_daily_micros:daily.toString(),global_monthly_micros:monthly.toString(),
  user_concurrency:c.userConcurrency,global_concurrency:c.globalConcurrency,
  input_micros_per_million:input.toString(),output_micros_per_million:output.toString(),
  reservation_ttl_seconds:c.reservationTtlSeconds };
}
// Operator-only configuration, not a runtime route. Always leaves admission disabled.
// The same lock as admission protects config changes; existing usage/identities are untouched.
export async function applyLaunchPolicy(pool:Pool, policy:LaunchPolicy) {
 if(policy.enabled!==false)throw Error('Configuration cannot enable admission');
 const c=await pool.connect();
 try {
  await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='3s'");
  await c.query('SELECT pg_advisory_xact_lock($1)',[19801220]);
  const columns=['enabled','user_daily_requests','user_daily_micros','global_daily_micros','global_monthly_micros','user_concurrency','global_concurrency','input_micros_per_million','output_micros_per_million','reservation_ttl_seconds'] as const;
  const result=await c.query(`UPDATE lifepilot_gateway.policy SET ${columns.map((k,i)=>`${k}=$${i+1}`).join(',')} WHERE id=true`,columns.map(key=>policy[key]));
  if(result.rowCount!==1)throw Error('Gateway migration must be applied first');
  await c.query('COMMIT');
 } catch(e) { await c.query('ROLLBACK').catch(()=>{});throw e; }
 finally {c.release();}
}
