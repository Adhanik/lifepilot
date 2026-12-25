import { readFile } from 'node:fs/promises';
import { launchPolicy, applyLaunchPolicy } from './launch-policy';
import { databasePool } from './runtime';
async function configure() {
 const [environment,action='--dry-run',...extra]=process.argv.slice(2);
 if(!['staging','production'].includes(environment)||!['--dry-run','--apply'].includes(action)||extra.length)throw Error('Use staging|production --dry-run|--apply');
 const policy=launchPolicy(JSON.parse(await readFile('backend/config/launch.json','utf8')),environment as 'staging'|'production',{
  input:process.env.AI_INPUT_MICROS_PER_MILLION??'',output:process.env.AI_OUTPUT_MICROS_PER_MILLION??''});
 if(action==='--dry-run'){console.log(JSON.stringify({environment,policy},null,2));return;}
 if(process.env.DEPLOYMENT_ENVIRONMENT!==environment || !process.env.EXPECTED_DATABASE_HOST || new URL(process.env.DATABASE_URL??'').hostname!==process.env.EXPECTED_DATABASE_HOST)throw Error('Explicit matching environment and expected database host required');
 const pool=databasePool(process.env);
 try {await applyLaunchPolicy(pool,policy);console.log('Policy prepared; admission remains disabled. Existing accounting retained.');}
 finally {await pool.end();}
}
if(require.main===module)void configure().catch(()=>{console.error('Policy preparation refused. Check approved prices, limits and target environment. No credentials logged.');process.exitCode=1;});
