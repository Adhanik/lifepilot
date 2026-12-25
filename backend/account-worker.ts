import { createClient } from '@supabase/supabase-js';
import { PostgresAccounts } from './accounts';
import { databasePool } from './runtime';
export async function deleteManagedUser(url:string,key:string,subject:string){
 if(new URL(url).protocol!=='https:'||!key.startsWith('sb_secret_'))throw Error('Protected Auth admin configuration required');
 const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,options)=>fetch(input,{...options,signal:AbortSignal.timeout(8000)})}});
 const {error}=await client.auth.admin.deleteUser(subject,false);
 // A retry after successful deletion/lost acknowledgement is already complete.
 if(error&&!(error.status===404&&error.code==='user_not_found'))throw Error('Managed account deletion unconfirmed');
}
async function run(){
 if(!['staging','production'].includes(process.env.DEPLOYMENT_ENVIRONMENT??'')||!process.env.EXPECTED_DATABASE_HOST||new URL(process.env.DATABASE_URL??'').hostname!==process.env.EXPECTED_DATABASE_HOST)throw Error('Explicit worker environment/target required');
 const pool=databasePool(process.env);try{
  const accounts=new PostgresAccounts(pool,process.env.ACCOUNT_HMAC_SECRET??'');let processed=0;
  while(processed<25&&await accounts.processOne(subject=>deleteManagedUser(process.env.SUPABASE_URL??'',process.env.SUPABASE_SECRET_KEY??'',subject)))processed++;
  await accounts.maintain();console.log(JSON.stringify({event:'account_maintenance_completed',processed}));
 }finally{await pool.end();}
}
if(require.main===module)void run().catch(()=>{console.error('Account maintenance incomplete; pending work retained. Check protected configuration and service availability.');process.exitCode=1;});
