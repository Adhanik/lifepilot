import { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { Card, Button } from '@/components/ui';
import { typography, colors } from '@/theme';
import { cloudAccount, cloudAuthConfigured, sendCloudCode, verifyCloudCode, signOutCloud } from './cloud-auth';
import { setCloudConsent } from './cloud-consent';
export function CloudAccessCard({ onConsentOff }: { onConsentOff: () => void }) {
  const db = useSQLiteContext(); const [email, setEmail] = useState(''); const [code, setCode] = useState('');
  const [account, setAccount] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [status, setStatus] = useState('');
  useEffect(() => { let active = true; void cloudAccount().then(value => { if (active) setAccount(value); }, () => { if (active) setStatus('Cloud sign-in could not be restored. Local reminders still work.'); }); return () => { active = false; }; }, []);
  if (!cloudAuthConfigured()) return null;
  const perform = async (action: () => Promise<void>) => {
    if (busy) return; setBusy(true); setStatus('');
    try { await action(); setAccount(await cloudAccount()); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  const inputStyle = { ...typography.bodySmall, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 12 };
  return <Card style={{ gap: 8, marginTop: 16 }}>
    <Text style={typography.subheading}>Cloud AI access</Text>
    <Text style={typography.caption}>Optional cloud access shares your email with Supabase for sign-in. Local commands and reminders do not require an account. Cloud access is currently invitation-only; signing in does not enable data sharing.</Text>
    {account ? <>
      <Text style={typography.bodySmall}>{account}</Text>
      <Button label="Sign out of cloud AI" disabled={busy} onPress={() => void perform(async () => { await setCloudConsent(db, false); onConsentOff(); await signOutCloud(); setStatus('Signed out of cloud AI.'); })} />
    </> : <>
      <TextInput testID="cloud-auth-email" accessibilityLabel="Cloud account email" style={inputStyle} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!busy} placeholder="Email address" />
      <Button label="Email a sign-in code" disabled={busy} onPress={() => void perform(async () => { await sendCloudCode(email.trim()); setStatus('If this email has access, a code will arrive shortly.'); })} />
      <TextInput testID="cloud-auth-code" accessibilityLabel="Email sign-in code" style={inputStyle} value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" maxLength={8} editable={!busy} placeholder="Code from email" />
      <Button label="Verify code" disabled={busy} onPress={() => void perform(async () => { await verifyCloudCode(email.trim(), code.trim()); setCode(''); setStatus('Signed in. Cloud AI sharing remains your choice.'); })} />
    </>}
    {status ? <Text accessibilityLiveRegion="polite" testID="cloud-auth-status" style={typography.caption}>{status}</Text> : null}
  </Card>;
}
