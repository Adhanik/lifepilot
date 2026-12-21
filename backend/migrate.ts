import { readFile } from 'node:fs/promises';
import { databasePool } from './runtime';
// Explicit operator command against a dedicated gateway database, never the app's SQLite.
async function migrate() {
  const pool = databasePool(process.env);
  try { await pool.query(await readFile('backend/migrations/001_gateway.sql', 'utf8')); console.log('Gateway schema prepared; admission remains disabled by default.'); }
  finally { await pool.end(); }
}
if (require.main === module) void migrate().catch(() => { console.error('Gateway migration failed. Check protected database logs; credentials are not logged here.'); process.exitCode = 1; });
