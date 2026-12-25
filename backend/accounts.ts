import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { AdmissionError, type Identity } from './admission';

export interface Accounts {
 prepare(identity:Identity):Promise<{receipt:string;state:string}>;
 confirm(identity:Identity,receipt:string):Promise<{state:string}>;
 status(receipt:string):Promise<{state:string}>;
}
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function budgetIdentity(email:string,secret:string){
 if(!/^[a-f0-9]{64,}$/.test(secret))throw Error('A protected stable account HMAC secret is required');
 let [local,domain,...extra]=email.trim().toLowerCase().split('@');
 if(!local||!domain||extra.length||email.length>254)throw new AdmissionError(401,'sign_in_required');
 if(domain==='googlemail.com')domain='gmail.com';
 // Conservative alias grouping prevents straightforward plus/dot recreation bypass.
 local=local.split('+')[0];if(domain==='gmail.com')local=local.replace(/\./g,'');
 return createHmac('sha256',secret).update('budget-v1:'+local+'@'+domain).digest('hex');
}
export function requireFreshConfirmation(i:Identity,now=Date.now()){
 const age=now/1000-(i.authenticatedAt??0);
 if(!i.email||age<0||age>300)throw new AdmissionError(401,'fresh_email_code_required');
}
export class PostgresAccounts implements Accounts {
 constructor(private pool:Pool,private secret:string){budgetIdentity('validate@example.invalid',secret);}
 identity(i:Identity):Identity{
  if(!i.email)throw new AdmissionError(401,'sign_in_required');
  return {...i,budgetKey:budgetIdentity(i.email,this.secret)};
 }
 private async tx<T>(work:(c:PoolClient)=>Promise<T>){
  const c=await this.pool.connect();try{
   await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='3s'");
   await c.query('SELECT pg_advisory_xact_lock(19801220)');const value=await work(c);await c.query('COMMIT');return value;
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
 }
 async prepare(i:Identity){
  requireFreshConfirmation(i);const bound=this.identity(i);
  const receipt=createHmac('sha256',this.secret).update('deletion-receipt-v1:'+i.subject).digest('hex');
  return this.tx(async c=>{
   if((await c.query('SELECT 1 FROM lifepilot_gateway.revoked_sessions WHERE subject=$1 AND session_id=$2',[i.subject,i.sessionId])).rowCount)throw new AdmissionError(401,'session_revoked');
   const principal=(await c.query('SELECT budget_key FROM lifepilot_gateway.principals WHERE subject=$1',[i.subject])).rows[0];
   // An externally changed email must not prevent deletion of this same authenticated subject.
   // Retain the original budget binding; never reset historical allowance on email change.
   const budgetKey=principal?.budget_key??bound.budgetKey;
   await c.query('UPDATE lifepilot_gateway.principals SET budget_key=$2 WHERE subject=$1',[i.subject,budgetKey]);
   await c.query('UPDATE lifepilot_gateway.requests SET budget_key=$2 WHERE subject=$1 AND budget_key IS NULL',[i.subject,budgetKey]);
   const row=(await c.query(`INSERT INTO lifepilot_gateway.account_deletions(subject,receipt_hash,state) VALUES($1,$2,'prepared')
    ON CONFLICT(subject) DO UPDATE SET receipt_hash=lifepilot_gateway.account_deletions.receipt_hash RETURNING state`,[i.subject,digest(receipt)])).rows[0];
   return {receipt,state:row.state as string};
  });
 }
 async confirm(i:Identity,receipt:string){
  requireFreshConfirmation(i);
  return this.tx(async c=>{
   if((await c.query('SELECT 1 FROM lifepilot_gateway.revoked_sessions WHERE subject=$1 AND session_id=$2',[i.subject,i.sessionId])).rowCount)throw new AdmissionError(401,'session_revoked');
   const row=(await c.query('SELECT state FROM lifepilot_gateway.account_deletions WHERE subject=$1 AND receipt_hash=$2',[i.subject,digest(receipt)])).rows[0];
   if(!row)throw new AdmissionError(400,'deletion_confirmation_required');
   await c.query('UPDATE lifepilot_gateway.principals SET enabled=false WHERE subject=$1',[i.subject]);
   if(row.state==='prepared')await c.query("UPDATE lifepilot_gateway.account_deletions SET state='pending',requested_at=clock_timestamp() WHERE subject=$1",[i.subject]);
   // New dispatch is denied under the same admission lock. Already dispatched work stays charged.
   await c.query("UPDATE lifepilot_gateway.requests SET state='cancelled',charged_micros=0,settled_at=clock_timestamp(),lease_until=clock_timestamp() WHERE subject=$1 AND state='reserved'",[i.subject]);
   return {state:row.state==='deleted'?'deleted':'pending'};
  });
 }
 async status(receipt:string){
  if(!/^[a-f0-9]{64}$/.test(receipt))throw new AdmissionError(400,'invalid_receipt');
  const r=(await this.pool.query('SELECT state FROM lifepilot_gateway.account_deletions WHERE receipt_hash=$1',[digest(receipt)])).rows[0];
  if(!r)throw new AdmissionError(404,'deletion_status_unavailable');return {state:r.state as string};
 }
 // Operator worker only. Claim expires after provider deadline; external hard-delete is idempotent.
 async processOne(removeAuth:(subject:string)=>Promise<void>){
  const claim=randomUUID();
  const job=await this.tx(async c=>(await c.query(`UPDATE lifepilot_gateway.account_deletions SET claim=$1,lease_until=clock_timestamp()+interval '2 minutes',attempts=attempts+1
   WHERE subject=(SELECT subject FROM lifepilot_gateway.account_deletions WHERE state='pending' AND retry_at<=clock_timestamp()
   AND (lease_until IS NULL OR lease_until<clock_timestamp()) ORDER BY requested_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING subject`,[claim])).rows[0]);
  if(!job)return false;
  try{
   await removeAuth(job.subject);
   await this.tx(async c=>{await c.query("UPDATE lifepilot_gateway.account_deletions SET state='deleted',deleted_at=clock_timestamp(),lease_until=NULL WHERE subject=$1 AND claim=$2 AND state='pending'",[job.subject,claim]);});
  }catch{
   await this.tx(async c=>{await c.query("UPDATE lifepilot_gateway.account_deletions SET lease_until=NULL,retry_at=clock_timestamp()+interval '1 minute' WHERE subject=$1 AND claim=$2 AND state='pending'",[job.subject,claim]);});
   // No provider body, email, token or subject in logs.
   throw Error('Account deletion deferred; durable retry retained');
  }
  await this.maintain();return true;
 }
 async maintain(){await this.tx(async c=>{
  // Drop no-longer-needed session/request/content fingerprints only after settlement. Unknown
  // provider outcomes keep minimal resolution evidence; never refund or release their concurrency.
  await c.query(`UPDATE lifepilot_gateway.requests r SET request_id='deleted-'||gen_random_uuid()::text,session_id='00000000-0000-0000-0000-000000000000',fingerprint=repeat('0',64),privacy_scrubbed=true
   FROM lifepilot_gateway.account_deletions d WHERE d.subject=r.subject AND d.state='deleted' AND NOT r.privacy_scrubbed AND r.state IN ('completed','completed_unmetered','cancelled')`);
  await c.query("DELETE FROM lifepilot_gateway.revoked_sessions WHERE subject IN (SELECT subject FROM lifepilot_gateway.account_deletions WHERE state='deleted')");
  await c.query(`DELETE FROM lifepilot_gateway.requests r USING lifepilot_gateway.account_deletions d
   WHERE d.subject=r.subject AND d.state='deleted' AND d.deleted_at<clock_timestamp()-interval '90 days'
   AND r.state IN ('completed','completed_unmetered','cancelled') AND r.reserved_at<clock_timestamp()-interval '90 days' AND r.settled_at<clock_timestamp()-interval '90 days'`);
  await c.query(`DELETE FROM lifepilot_gateway.principals p USING lifepilot_gateway.account_deletions d WHERE d.subject=p.subject AND d.state='deleted'
   AND d.deleted_at<clock_timestamp()-interval '90 days' AND NOT EXISTS(SELECT 1 FROM lifepilot_gateway.requests r WHERE r.subject=p.subject)`);
  await c.query(`DELETE FROM lifepilot_gateway.account_deletions d WHERE (state='prepared' AND requested_at<clock_timestamp()-interval '1 day')
   OR (state='deleted' AND deleted_at<clock_timestamp()-interval '90 days' AND NOT EXISTS(SELECT 1 FROM lifepilot_gateway.requests r WHERE r.subject=d.subject))`);
 });}
}
