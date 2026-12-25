import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
export type Identity={subject:string;sessionId:string;email?:string;authenticatedAt?:number;budgetKey?:string};
export class AdmissionError extends Error { constructor(public status:number,public code:string){super(code);} }
export const MAX_INPUT_TOKENS=32768, MAX_OUTPUT_TOKENS=1200;
const LOCK=19801220;
const live="(state IN ('dispatched','uncertain') OR (state='reserved' AND lease_until > clock_timestamp()))";
const policySchema=z.object({enabled:z.literal(true),user_daily_requests:z.number().int().positive(),user_daily_micros:z.coerce.bigint().positive(),global_daily_micros:z.coerce.bigint().positive(),global_monthly_micros:z.coerce.bigint().positive(),user_concurrency:z.number().int().positive(),global_concurrency:z.number().int().positive(),input_micros_per_million:z.coerce.bigint().positive(),output_micros_per_million:z.coerce.bigint().positive(),reservation_ttl_seconds:z.number().int().min(30).max(900)});
export const cost=(input:number,output:number,inputPrice:bigint,outputPrice:bigint)=>(BigInt(input)*inputPrice+BigInt(output)*outputPrice+999999n)/1000000n;
export type Usage={prompt_tokens:number;completion_tokens:number};
export interface Admission {
 ready():Promise<boolean>;
 reserve(identity:Identity,id:string,fingerprint:string):Promise<void>;
 dispatch(identity:Identity,id:string):Promise<void>;
 settle(identity:Identity,id:string,outcome:{dispatched:boolean;providerComplete:boolean;usage?:Usage}):Promise<void>;
 revoke(identity:Identity):Promise<void>;
}
export class PostgresAdmission implements Admission {
 constructor(private pool:Pool){}
 private async tx<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{
  const c=await this.pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='3s'");await c.query('SELECT pg_advisory_xact_lock($1)',[LOCK]);const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK').catch(()=>undefined);throw e;}finally{c.release();}
 }
 private async policy(c:Pick<PoolClient,'query'>){const row=(await c.query('SELECT * FROM lifepilot_gateway.policy WHERE id=true')).rows[0];const p=policySchema.safeParse(row);if(!p.success)throw new AdmissionError(503,'cloud_disabled');return p.data;}
 private async authorized(c:PoolClient,i:Identity){
  const p=(await c.query('SELECT enabled FROM lifepilot_gateway.principals WHERE subject=$1',[i.subject])).rows[0];
  if((await c.query("SELECT 1 FROM lifepilot_gateway.account_deletions WHERE subject=$1 AND state IN ('pending','deleted')",[i.subject])).rowCount)throw new AdmissionError(403,'account_deleted');
  if(!p?.enabled)throw new AdmissionError(403,'cloud_access_unavailable');
  if((await c.query('SELECT 1 FROM lifepilot_gateway.revoked_sessions WHERE subject=$1 AND session_id=$2',[i.subject,i.sessionId])).rowCount)throw new AdmissionError(401,'session_revoked');
 }
 async ready(){try{await this.policy(this.pool);await this.pool.query('SELECT receipt_hash FROM lifepilot_gateway.account_deletions LIMIT 0');await this.pool.query('SELECT budget_key,privacy_scrubbed FROM lifepilot_gateway.requests LIMIT 0');return true;}catch{return false;}}
 async reserve(i:Identity,id:string,fingerprint:string){await this.tx(async c=>{
  const p=await this.policy(c);
  // Optional public enrollment is a durable operator switch, never client-controlled.
  // Invitation staging remains the default. Account creation alone cannot consume AI budget.
  const known=(await c.query('SELECT 1 FROM lifepilot_gateway.principals WHERE subject=$1',[i.subject])).rowCount;
  if(!known&&i.budgetKey){
   const gate=(await c.query("SELECT *, (clock_timestamp() AT TIME ZONE 'UTC')::date AS today,registration_last_at>clock_timestamp()-interval '1 minute' AS registration_recent FROM lifepilot_gateway.policy WHERE id=true")).rows[0];
   if(gate.public_registration){
    if((await c.query("SELECT 1 FROM lifepilot_gateway.account_deletions WHERE subject=$1 AND state IN ('pending','deleted')",[i.subject])).rowCount)throw new AdmissionError(403,'account_deleted');
    const count=String(gate.registration_day)===String(gate.today)?gate.registration_count:0;
    if(count>=gate.registration_daily_limit||gate.registration_recent)throw new AdmissionError(429,'cloud_registration_busy');
    await c.query('INSERT INTO lifepilot_gateway.principals(subject,enabled,budget_key) VALUES($1,true,$2)',[i.subject,i.budgetKey]);
    await c.query("UPDATE lifepilot_gateway.policy SET registration_day=(clock_timestamp() AT TIME ZONE 'UTC')::date,registration_count=$1,registration_last_at=clock_timestamp() WHERE id=true",[count+1]);
   }
  }
  await this.authorized(c,i);
  if(i.budgetKey){
   await c.query('UPDATE lifepilot_gateway.principals SET budget_key=$2 WHERE subject=$1 AND (budget_key IS NULL OR budget_key=$2)',[i.subject,i.budgetKey]);
   const bound=(await c.query('SELECT budget_key FROM lifepilot_gateway.principals WHERE subject=$1',[i.subject])).rows[0];
   if(bound?.budget_key!==i.budgetKey)throw new AdmissionError(403,'account_identity_changed');
   await c.query('UPDATE lifepilot_gateway.requests SET budget_key=$2 WHERE subject=$1 AND budget_key IS NULL',[i.subject,i.budgetKey]);
  }
  const previous=(await c.query('SELECT fingerprint FROM lifepilot_gateway.requests WHERE subject=$1 AND request_id=$2',[i.subject,id])).rows[0];
  if(previous)throw new AdmissionError(409,previous.fingerprint===fingerprint?'request_already_attempted':'request_id_conflict');
  // UTC buckets include admission, settlement and unresolved live reservations crossing midnight.
  const day="date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";
  const month="date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";
  const today=`(reserved_at >= ${day} OR settled_at >= ${day} OR (${live}))`;
  const monthly=`(reserved_at >= ${month} OR settled_at >= ${month} OR (${live}))`;
  const counts=(await c.query(`SELECT
   count(*) FILTER(WHERE COALESCE(budget_key,subject::text)=$1 AND ${today}) AS user_count,
   COALESCE(sum(charged_micros) FILTER(WHERE COALESCE(budget_key,subject::text)=$1 AND ${today}),0) AS user_cost,
   COALESCE(sum(charged_micros) FILTER(WHERE ${today}),0) AS day_cost,
   COALESCE(sum(charged_micros) FILTER(WHERE ${monthly}),0) AS month_cost,
   count(*) FILTER(WHERE COALESCE(budget_key,subject::text)=$1 AND ${live}) AS user_active,
   count(*) FILTER(WHERE ${live}) AS global_active FROM lifepilot_gateway.requests`,[i.budgetKey??i.subject])).rows[0];
  const reserve=cost(MAX_INPUT_TOKENS,MAX_OUTPUT_TOKENS,p.input_micros_per_million,p.output_micros_per_million);
  if(BigInt(counts.user_count)>=BigInt(p.user_daily_requests)||BigInt(counts.user_cost)+reserve>p.user_daily_micros)throw new AdmissionError(429,'cloud_allowance_exhausted');
  if(BigInt(counts.day_cost)+reserve>p.global_daily_micros||BigInt(counts.month_cost)+reserve>p.global_monthly_micros)throw new AdmissionError(503,'cloud_budget_exhausted');
  if(Number(counts.user_active)>=p.user_concurrency||Number(counts.global_active)>=p.global_concurrency)throw new AdmissionError(429,'cloud_busy');
  await c.query(`INSERT INTO lifepilot_gateway.requests(subject,request_id,session_id,fingerprint,state,lease_until,reserved_micros,charged_micros,input_price,output_price,budget_key)
   VALUES($1,$2,$3,$4,'reserved',clock_timestamp()+($5::integer*interval '1 second'),$6,$6,$7,$8,$9)`,[i.subject,id,i.sessionId,fingerprint,p.reservation_ttl_seconds,reserve.toString(),p.input_micros_per_million.toString(),p.output_micros_per_million.toString(),i.budgetKey??null]);
 });}
 async dispatch(i:Identity,id:string){await this.tx(async c=>{
  await this.policy(c);await this.authorized(c,i);
  const r=await c.query(`UPDATE lifepilot_gateway.requests SET state='dispatched' WHERE subject=$1 AND request_id=$2 AND session_id=$3 AND state='reserved' AND lease_until>clock_timestamp() RETURNING request_id`,[i.subject,id,i.sessionId]);
  if(r.rowCount!==1)throw new AdmissionError(409,'request_already_attempted');
 });}
 async settle(i:Identity,id:string,o:{dispatched:boolean;providerComplete:boolean;usage?:Usage}){await this.tx(async c=>{
  const r=(await c.query('SELECT * FROM lifepilot_gateway.requests WHERE subject=$1 AND request_id=$2 AND session_id=$3 FOR UPDATE',[i.subject,id,i.sessionId])).rows[0];
  if(!r||!['reserved','dispatched'].includes(r.state))return;
  // Never refund a request durably marked dispatched based on a stale caller flag.
  const dispatched=o.dispatched||r.state==='dispatched';
  const usage=z.object({prompt_tokens:z.number().int().nonnegative().max(10000000),completion_tokens:z.number().int().nonnegative().max(10000000)}).safeParse(o.usage);
  const metered=dispatched&&o.providerComplete&&usage.success;
  let charged=dispatched?BigInt(r.reserved_micros):0n;
  if(metered)charged=cost(usage.data.prompt_tokens,usage.data.completion_tokens,BigInt(r.input_price),BigInt(r.output_price));
  const breach=metered&&(usage.data.prompt_tokens>MAX_INPUT_TOKENS||usage.data.completion_tokens>MAX_OUTPUT_TOKENS||charged>BigInt(r.reserved_micros));
  if(breach){charged=charged>BigInt(r.reserved_micros)?charged:BigInt(r.reserved_micros);await c.query('UPDATE lifepilot_gateway.policy SET enabled=false WHERE id=true');}
  const state=!dispatched?'cancelled':!o.providerComplete?'uncertain':metered?'completed':'completed_unmetered';
  await c.query(`UPDATE lifepilot_gateway.requests SET state=$3,charged_micros=$4,settled_at=clock_timestamp(),lease_until=CASE WHEN $5 THEN clock_timestamp() ELSE lease_until END,input_tokens=$6,output_tokens=$7 WHERE subject=$1 AND request_id=$2`,[i.subject,id,state,charged.toString(),!dispatched||o.providerComplete,metered?usage.data.prompt_tokens:null,metered?usage.data.completion_tokens:null]);
 });}
 async revoke(i:Identity){await this.tx(async c=>{await c.query('INSERT INTO lifepilot_gateway.revoked_sessions(subject,session_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[i.subject,i.sessionId]);});}
}
