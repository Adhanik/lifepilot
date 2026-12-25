import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {AdmissionError,type Identity} from './admission';
export type Authenticate=(token:string,signal:AbortSignal)=>Promise<Identity>;
const claimsSchema=z.object({sub:z.string().uuid(),session_id:z.string().uuid(),exp:z.number(),iat:z.number(),iss:z.string(),aud:z.union([z.string(),z.array(z.string())]),is_anonymous:z.boolean().optional(),amr:z.array(z.object({method:z.string(),timestamp:z.number()})).optional()});
export function validateIdentity(claims:unknown,user:{id:string;is_anonymous?:boolean;email_confirmed_at?:string;email?:string},issuer:string,now=Date.now()):Identity{
 const parsed=claimsSchema.safeParse(claims);if(!parsed.success)throw new AdmissionError(401,'sign_in_required');const c=parsed.data;
 if(c.sub!==user.id||c.iss!==issuer||!(Array.isArray(c.aud)?c.aud:[c.aud]).includes('authenticated')||c.exp*1000<=now||c.iat*1000>now+30000||c.exp<=c.iat||c.exp-c.iat>3600||c.is_anonymous||user.is_anonymous||!user.email_confirmed_at)throw new AdmissionError(401,'sign_in_required');
 const otp=c.amr?.filter(a=>a.method==='otp').sort((a,b)=>b.timestamp-a.timestamp)[0];
 return {subject:c.sub,sessionId:c.session_id,...(user.email?{email:user.email}:{}),...(otp?{authenticatedAt:otp.timestamp}:{})};
}
export function supabaseAuthenticator(url:string,publishableKey:string):Authenticate{
 if(new URL(url).protocol!=='https:'||!publishableKey)throw new Error('HTTPS authentication configuration required');
 return async(token,signal)=>{
  const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,options)=>fetch(input,{...options,signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])})}});
  const claims=await client.auth.getClaims(token);const user=await client.auth.getUser(token);
  if(claims.error||user.error){const status=claims.error?.status??user.error?.status??0;throw new AdmissionError(status===0||status>=500?503:401,status===0||status>=500?'authentication_unavailable':'sign_in_required');}
  if(!user.data.user)throw new AdmissionError(401,'sign_in_required');
  return validateIdentity(claims.data?.claims,user.data.user,url.replace(/\/$/,'')+'/auth/v1');
 };
}
