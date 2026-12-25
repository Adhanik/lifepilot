import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { sessionStorage } from './auth-storage';
let client: SupabaseClient | undefined;
export function cloudAuthConfigured() { return Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY); }
function authClient() {
  if (client) return client;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key?.startsWith('sb_publishable_') || new URL(url).protocol !== 'https:') throw Error('Cloud sign-in is not available yet. Local reminders still work.');
  if (!requireOptionalNativeModule('ExpoSecureStore')) throw Error('Cloud sign-in needs the updated LifePilot build. Local reminders still work.');
  const secure = require('expo-secure-store') as typeof import('expo-secure-store');
  const storage = sessionStorage({
    getItemAsync: key => secure.getItemAsync(key),
    setItemAsync: (key, value) => secure.setItemAsync(key, value, { keychainAccessible: secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
    deleteItemAsync: key => secure.deleteItemAsync(key),
  });
  client = createClient(url, key, { auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
  return client;
}
export async function cloudAccount() {
  if (!cloudAuthConfigured()) return null;
  const { data, error } = await authClient().auth.getSession();
  if (error) throw Error('Cloud sign-in could not be restored. Please sign in again.');
  return data.session?.user.email ?? null;
}
export const cloudRegistrationOpen=()=>process.env.EXPO_PUBLIC_CLOUD_REGISTRATION==='public';
export async function sendCloudCode(email: string, existingOnly=false) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw Error('Enter a valid email address.');
  const { error } = await authClient().auth.signInWithOtp({ email, options: { shouldCreateUser: !existingOnly&&cloudRegistrationOpen() } });
  if (error) throw Error('Could not send a code. Check your connection and cloud access, then try again.');
}
export async function verifyCloudCode(email: string, token: string) {
  if (!/^\d{6,8}$/.test(token)) throw Error('Enter the code from your email.');
  const { error } = await authClient().auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw Error('The code could not be verified. Check it or request a new code.');
}
export async function cloudAccessToken(): Promise<string | null> {
  if (__DEV__ && !cloudAuthConfigured()) return null; // Existing loopback development gateway only.
  const { data, error } = await authClient().auth.getSession();
  if (error || !data.session) throw Error('Sign in to cloud AI in Settings. Local reminders do not require an account.');
  return data.session.access_token;
}
export async function signOutCloud() {
  const token = await cloudAccessToken();
  const gateway = process.env.EXPO_PUBLIC_AI_GATEWAY_URL;
  if (!token || !gateway || new URL(gateway).protocol !== 'https:') throw Error('Cloud sign-out is unavailable. Turn off cloud AI to stop requests.');
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(new URL('/v1/session/revoke', gateway).toString(), { method: 'POST', signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });
    if (!response.ok) throw Error('unconfirmed');
    // Gateway revocation is durable even if managed-auth sign-out subsequently fails.
    const { error } = await authClient().auth.signOut({ scope: 'local' });
    if (error) throw Error('unconfirmed');
  } catch { throw Error('Could not finish cloud sign-out. Cloud AI is off; reconnect and retry sign-out.'); }
  finally { clearTimeout(timeout); }
}

// Deletion receipt is a bearer capability for status only, never an Auth credential.
// Persist it in Keychain before confirmation so a lost response/restart is recoverable.
function deletionStore(){
 authClient();
 return require('expo-secure-store') as typeof import('expo-secure-store');
}
class DeletionFeedback extends Error {}
const deletionReceiptKey='lifepilot.cloud-account-deletion.v1';
async function deletionRequest(action:string,body:object,authenticated=true){
 const gateway=process.env.EXPO_PUBLIC_AI_GATEWAY_URL;
 if(!gateway||new URL(gateway).protocol!=='https:')throw Error('Cloud account service is unavailable. Local reminders still work.');
 const token=authenticated?await cloudAccessToken():null;
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);
 try{
  const response=await fetch(new URL('/v1/account/deletion/'+action,gateway).toString(),{method:'POST',signal:controller.signal,
   headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
  if(response.status===401)throw new DeletionFeedback('Request a new email code and verify it before deleting your cloud account.');
  if(!response.ok)throw new DeletionFeedback('Deletion is not confirmed. Check its status or reconnect and retry. Your local reminders are unchanged.');
  const result=await response.json();
  if(!['prepared','pending','deleted'].includes(result.state))throw new DeletionFeedback('Deletion status could not be verified.');
  return result as {state:'prepared'|'pending'|'deleted';receipt?:string};
 }catch(error){if(error instanceof DeletionFeedback)throw error;throw new DeletionFeedback('Could not confirm account deletion. Check its status when you reconnect. Local reminders are unchanged.');}
 finally{clearTimeout(timeout);}
}
export async function prepareCloudDeletion(){
 const result=await deletionRequest('prepare',{});
 if(!result.receipt||!/^[a-f0-9]{64}$/.test(result.receipt))throw Error('Deletion confirmation could not be prepared.');
 const {data}=await authClient().auth.getSession();
 const store=deletionStore();await store.setItemAsync(deletionReceiptKey,JSON.stringify({subject:data.session?.user.id,receipt:result.receipt,gateway:process.env.EXPO_PUBLIC_AI_GATEWAY_URL}),{keychainAccessible:store.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
 return result.state;
}
async function savedDeletionReceipt(){
 if(!cloudAuthConfigured())return null;
 const raw=await deletionStore().getItemAsync(deletionReceiptKey);if(!raw)return null;
 const saved=JSON.parse(raw);
 if(saved.gateway!==process.env.EXPO_PUBLIC_AI_GATEWAY_URL||!/^[a-f0-9]{64}$/.test(saved.receipt))throw Error('Deletion receipt belongs to a different cloud configuration.');
 return saved as {receipt:string;subject?:string};
}
export async function confirmCloudDeletion(confirmation:string){
 if(confirmation!=='DELETE')throw Error('Type DELETE to confirm. This removes only your cloud account.');
 const saved=await savedDeletionReceipt();if(!saved)throw Error('Verify a fresh email code before confirming deletion.');
 const result=await deletionRequest('confirm',{receipt:saved.receipt,confirmation});
 if(result.state==='prepared')throw Error('Deletion has not been confirmed.');
 // Durable acknowledgement precedes credential clearing; status receipt survives sign-out.
 const {error}=await authClient().auth.signOut({scope:'local'});
 if(error)throw Error('Deletion was requested and cloud access is blocked. Check status to finish signing out on this device.');
 return result.state;
}
export async function cloudDeletionStatus(){
 const saved=await savedDeletionReceipt();if(!saved)return null;
 const result=await deletionRequest('status',{receipt:saved.receipt},false);
 const {data}=await authClient().auth.getSession();
 if(result.state!=='prepared'&&saved.subject&&data.session?.user.id===saved.subject){
  const {error}=await authClient().auth.signOut({scope:'local'});
  if(error)throw Error('Cloud access is blocked, but this device could not finish signing out. Check deletion status again.');
 }
 return result.state;
}
