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
export async function sendCloudCode(email: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw Error('Enter a valid email address.');
  const { error } = await authClient().auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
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
