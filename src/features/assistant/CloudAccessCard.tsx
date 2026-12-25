import { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { Card, Button } from '@/components/ui';
import { typography, colors } from '@/theme';
import { cloudAccount, cloudAuthConfigured, sendCloudCode, verifyCloudCode, signOutCloud, prepareCloudDeletion, confirmCloudDeletion, cloudDeletionStatus, cloudRegistrationOpen } from './cloud-auth';
import { setCloudConsent } from './cloud-consent';
export function CloudAccessCard({ onConsentOff }: { onConsentOff: () => void }) {
  const db = useSQLiteContext(); const [email, setEmail] = useState(''); const [code, setCode] = useState('');
  const [deleting,setDeleting]=useState(false); const [deletionReady,setDeletionReady]=useState(false); const [confirmation,setConfirmation]=useState('');
  const [account, setAccount] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [status, setStatus] = useState('');
  useEffect(() => { let active = true; void cloudAccount().then(value => { if (active) setAccount(value); }, () => { if (active) setStatus('Cloud sign-in could not be restored. Local reminders still work.'); }); return () => { active = false; }; }, []);
  if (!cloudAuthConfigured()) return null;
  const perform = async (action: () => Promise<void>) => {
    if (busy) return; setBusy(true); setStatus('');
    try { await action(); setAccount(await cloudAccount()); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  const deletionMessage=(state:string|null)=>state==='deleted'?'Your cloud account has been deleted. Local tasks and reminders are unchanged. Limited usage/security records are retained for up to 90 days; unresolved billing may take longer.':state==='pending'?'Deletion requested. Cloud access is blocked while account removal finishes. Local reminders are unchanged. Check deletion status for completion.':state==='prepared'?'Deletion is not confirmed. Verify a fresh email code and confirm to continue.':'No deletion request is saved on this device.';
  const inputStyle = { ...typography.bodySmall, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 12 };
  return <Card style={{ gap: 8, marginTop: 16 }}>
    <Text style={typography.subheading}>Cloud AI access</Text>
    <Text style={typography.caption}>Optional cloud access shares your email with Supabase for sign-in. Local commands and reminders do not require an account. {cloudRegistrationOpen()?'Sign in or create a cloud account with your email. Access is subject to verification and anti-abuse limits.':'Cloud access is currently invitation-only.'} Signing in does not enable data sharing.</Text>
    {account ? <>
      <Text style={typography.bodySmall}>{account}</Text>
      <Button label="Sign out of cloud AI" disabled={busy} onPress={() => void perform(async () => { await setCloudConsent(db, false); onConsentOff(); await signOutCloud(); setStatus('Signed out of cloud AI.'); })} />
      <Button label="Delete cloud account" testID="cloud-delete-start" disabled={busy} onPress={()=>{setDeleting(true);setDeletionReady(false);setConfirmation('');setCode('');}} />
      {deleting?<>
        <Text style={typography.caption}>This permanently deletes your cloud sign-in account. Your local tasks, reminders, conversations and settings stay on this device. Limited usage/security records are kept for up to 90 days to prevent abuse and preserve billing; unresolved requests may take longer. Data already sent to providers follows their retention policies. Verify a new email code, then type DELETE. Cloud sharing will be turned off.</Text>
        <Button label="Send deletion confirmation code" testID="cloud-delete-code-send" disabled={busy} onPress={()=>void perform(async()=>{await sendCloudCode(account,true);setDeletionReady(false);setStatus('Check your email for a fresh confirmation code.');})} />
        <TextInput testID="cloud-delete-code" accessibilityLabel="Deletion confirmation code" style={inputStyle} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} editable={!busy} placeholder="New email code" />
        <Button label="Verify deletion code" disabled={busy} onPress={()=>void perform(async()=>{await verifyCloudCode(account,code.trim());await prepareCloudDeletion();setDeletionReady(true);setCode('');setStatus('Code verified. Type DELETE to confirm cloud account deletion.');})} />
        <TextInput testID="cloud-delete-confirmation" accessibilityLabel="Type DELETE to confirm cloud account deletion" style={inputStyle} value={confirmation} onChangeText={setConfirmation} editable={!busy} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" />
        <Button label="Permanently delete cloud account" testID="cloud-delete-confirm" disabled={busy||!deletionReady||confirmation!=='DELETE'} onPress={()=>void perform(async()=>{await setCloudConsent(db,false);onConsentOff();const state=await confirmCloudDeletion(confirmation);setDeleting(false);setDeletionReady(false);setConfirmation('');setStatus(deletionMessage(state));})} />
        <Button label="Cancel deletion" disabled={busy} onPress={()=>{setDeleting(false);setDeletionReady(false);setCode('');setConfirmation('');}} />
      </>:null}
    </> : <>
      <TextInput testID="cloud-auth-email" accessibilityLabel="Cloud account email" style={inputStyle} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!busy} placeholder="Email address" />
      <Button label="Email a sign-in code" disabled={busy} onPress={() => void perform(async () => { await sendCloudCode(email.trim()); setStatus('If this email has access, a code will arrive shortly.'); })} />
      <TextInput testID="cloud-auth-code" accessibilityLabel="Email sign-in code" style={inputStyle} value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" maxLength={8} editable={!busy} placeholder="Code from email" />
      <Button label="Verify code" disabled={busy} onPress={() => void perform(async () => { await verifyCloudCode(email.trim(), code.trim()); setCode(''); setStatus('Signed in. Cloud AI sharing remains your choice.'); })} />
    </>}
    <Button label="Check cloud account deletion status" testID="cloud-delete-status" disabled={busy} onPress={()=>void perform(async()=>{const state=await cloudDeletionStatus();if(state==='pending'||state==='deleted'){await setCloudConsent(db,false);onConsentOff();}setStatus(deletionMessage(state));})} />
    {status ? <Text accessibilityLiveRegion="polite" testID="cloud-auth-status" style={typography.caption}>{status}</Text> : null}
  </Card>;
}
