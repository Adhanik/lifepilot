import { Pool } from 'pg';
import { createGateway } from './server';
import { PostgresAdmission } from './admission';
import { supabaseAuthenticator } from './auth';
import { PostgresAccounts } from './accounts';

export function databasePool(environment: NodeJS.ProcessEnv) {
  const url = new URL(environment.DATABASE_URL ?? '');
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('PostgreSQL URL required');
  // pg connection string SSL options can replace the SSL object. Never accept that override.
  for (const key of [...url.searchParams.keys()]) if (/^ssl/i.test(key)) url.searchParams.delete(key);
  const pool = new Pool({ connectionString: url.toString(), max: 6, connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000, query_timeout: 6000,
    ssl: { rejectUnauthorized: true, ...(environment.DATABASE_CA_PEM ? { ca: environment.DATABASE_CA_PEM } : {}) },
  });
  pool.on('error', () => console.error(JSON.stringify({ event: 'gateway_database_connection_failed' })));
  return pool;
}
export function startGateway(environment = process.env) {
  let pool: Pool | undefined;
  const production = environment.NODE_ENV === 'production';
  if (production && environment.GATEWAY_ENABLED !== 'true') throw new Error('Production gateway is disabled');
  const accounts = production ? new PostgresAccounts(pool=databasePool(environment),environment.ACCOUNT_HMAC_SECRET??'') : undefined;
  const authenticate=production?supabaseAuthenticator(environment.SUPABASE_URL??'',environment.SUPABASE_PUBLISHABLE_KEY??''):undefined;
  const security = production ? {
    authenticate: async (token:string,signal:AbortSignal)=>accounts!.identity(await authenticate!(token,signal)),
    admission: new PostgresAdmission(pool!),accounts,
  } : undefined;
  const server = createGateway({ environment, security });
  server.listen(Number(environment.PORT ?? environment.AI_GATEWAY_PORT ?? 8787), environment.AI_GATEWAY_HOST ?? '127.0.0.1', () => console.log('LifePilot gateway listening'));
  const shutdown = () => { server.close(() => { void pool?.end(); }); };
  process.once('SIGTERM', shutdown); process.once('SIGINT', shutdown);
  return server;
}
