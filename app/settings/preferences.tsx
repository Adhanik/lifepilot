import { CloudAccessCard } from '@/features/assistant/CloudAccessCard';
import { cloudConsentEnabled, setCloudConsent } from '@/features/assistant/cloud-consent';
import { isFollowupTestEnabled, setFollowupTestEnabled } from "@/features/reminders/development-followup";
import { router } from "expo-router";
import { IconButton } from "@/components/ui/IconButton";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, TextInput, View, Linking, Alert } from "react-native";
import { useEffect, useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { useTasks } from "@/features/tasks/TaskContext";
import { reconcileReminders, reconciliationStatus, subscribeSchedulingChanges, isNotificationPending } from "@/features/reminders/notification-service";
import {
  getNotificationPermission,
  notificationDiagnostics,
  lastNotificationActionDiagnostics,
} from "@/features/reminders/notification-service";
import { Button, Card, Screen } from "@/components/ui";
import { FollowupSettingsCard } from "@/features/reminders/components/FollowupSettingsCard";
import { colors, radii, spacing, typography } from "@/theme";

export default function SettingsScreen() {
  const [cloudEnabled,setCloudEnabled]=useState(false);
  const [consentBusy,setConsentBusy]=useState(false);
  const [accelerated, setAccelerated] = useState(isFollowupTestEnabled);
  const [reconciling, setReconciling] = useState(false);
  const [testStatus, setTestStatus] = useState("");
  const [taskDetailsVisible, setTaskDetailsVisible] = useState(false);
  const [diagnostics, setDiagnostics] = useState("");
  const [permission, setPermission] = useState("Checking…");
  const db = useSQLiteContext();
  useEffect(()=>{void cloudConsentEnabled(db).then(setCloudEnabled).catch(()=>setCloudEnabled(false));},[db]);
  const [liveReconciliation,setLiveReconciliation] = useState(()=>reconciliationStatus(db));
  useEffect(()=>subscribeSchedulingChanges(()=>setLiveReconciliation(reconciliationStatus(db))),[db]);
  const { tasks, followupSettings, updateFollowupSettings, settingsSchedulingStatus } = useTasks();
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => { if (active) setPermission("Permission status unverified"); }, 5000);
    void getNotificationPermission().then(result => { clearTimeout(timer); if (active) setPermission(result.granted ? "Enabled" : "Not enabled"); }, () => { clearTimeout(timer); if (active) setPermission("Permission status unverified"); });
    return () => { active = false; clearTimeout(timer); };
  }, []);
  const report = diagnostics ? JSON.parse(diagnostics) : null;
  const summary = report?.summary;
  const localTime = (at: string | null) => at ? new Date(at).toLocaleString() : 'None';
  return (
    <Screen
      title="Settings"
      action={
        <IconButton
          icon="close"
          label="Close settings"
          testID="close-settings"
          onPress={() => router.back()}
        />
      }
    >
      <Text style={[typography.label, { marginBottom: 8 }]}>
        Reminders & follow-ups
      </Text>
      <FollowupSettingsCard
        settings={followupSettings}
        onSave={updateFollowupSettings}
      />
      {settingsSchedulingStatus ? <Text testID="settings-scheduling-status" style={typography.caption}>{settingsSchedulingStatus}</Text> : null}

      <Card muted style={styles.notificationCard}>
        <Text style={typography.subheading}>Notifications</Text>
        <Text style={typography.bodySmall}>
          Local reminders stay on this device. No remote push service is used.
        </Text>
        <Text style={[typography.subheading, { color: colors.primary }]}>
          {permission}
        </Text>
        {permission !== "Enabled" ? (
          <Button
            label="Open iPhone Settings"
            variant="secondary"
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
      </Card>

      <Card style={{ gap: 8, marginBottom: 16 }}>
        <Text style={typography.subheading}>Assistant & privacy</Text>
        <Text style={typography.bodySmall}>
          Supported reminder commands work on your device. Other requests use
          cloud AI only with your permission. When enabled, your message, up to eight recent messages and up to 50 relevant task titles, statuses and due dates are sent through the LifePilot gateway to RouterHub and its AI provider. Voice audio stays on this device. Task description fields and notification records are not added to context. Anything you include in your messages may be shared.
        </Text>
        <Text style={typography.caption}>
          Cloud AI is optional. Turning it off stops new requests and cancels active requests where possible; information already transmitted cannot be recalled. Local reminders continue to work.
        </Text>
      </Card>
      <Button testID="cloud-ai-consent" disabled={consentBusy} label={cloudEnabled ? "Turn off cloud AI" : "Enable cloud AI"} onPress={()=>{
        const save=async(enabled:boolean)=>{setConsentBusy(true);try{await setCloudConsent(db,enabled);setCloudEnabled(enabled);}catch{Alert.alert('Could not save preference','Please retry.');}finally{setConsentBusy(false);}};
        if(cloudEnabled)void save(false);else Alert.alert('Allow cloud AI data sharing?','Your messages and relevant task titles, statuses and due dates will be shared with RouterHub and its AI provider to answer requests. This is optional. You can withdraw permission here at any time.',[{text:'Not now',style:'cancel'},{text:'Allow',onPress:()=>void save(true)}]);
      }}/>
      <CloudAccessCard onConsentOff={()=>setCloudEnabled(false)} />
      {__DEV__ ? (
        <Card style={styles.notificationCard}>
          <Text style={typography.subheading}>Development testing override</Text>
          <Text style={typography.caption}>Disabled by default. First follow-up in 1 minute; Persistent repeats every 2 minutes. Quiet hours and limits still apply. Normal preferences are unchanged. Restart disables the override; opening LifePilot reconciles pending requests.</Text>
          <Button testID="followup-test-toggle" disabled={reconciling} label={accelerated ? "Disable accelerated follow-ups" : "Enable accelerated follow-ups"} onPress={() => {
            const next = !accelerated;
            setFollowupTestEnabled(next); setAccelerated(next); setReconciling(true); setTestStatus("Reconciling native requests…");
            void reconcileReminders(db, tasks,'testing').then(() => notificationDiagnostics(db)).then(items => { setDiagnostics(JSON.stringify(items, null, 2)); setTestStatus(next ? "Testing override enabled. Inspect requests; delivery still needs observation." : "Testing override disabled. Normal policy reconciled."); }).catch(error => { const pending = String(error.message).includes("still pending"); setTestStatus(pending ? "Reconciliation is still pending. Completion has not been confirmed." : "Reconciliation failed. Retry before testing."); Alert.alert(pending ? "Reconciliation pending" : "Notification reconciliation failed", String(error.message)); }).finally(() => setReconciling(false));
          }} />
          <Text testID="followup-test-status" style={typography.caption}>{testStatus}</Text>
          <Text style={typography.subheading}>Reminder diagnostics</Text>
          <Text style={typography.caption}>
            Development only. Inspect pending and presented identifiers,
            triggers, and persisted task state.
          </Text>
          <Button
            label="Inspect last notification action"
            variant="secondary"
            onPress={() =>
              void lastNotificationActionDiagnostics().then((item) =>
                setDiagnostics(JSON.stringify(item, null, 2)),
              )
            }
          />
          <Button
            testID="inspect-notifications"
            label="Inspect all notifications"
            variant="secondary"
            onPress={() =>
              void notificationDiagnostics(db).then((items) => {
                setLiveReconciliation(reconciliationStatus(db));
                setDiagnostics(JSON.stringify(items, null, 2));
              }).catch(error => Alert.alert("Diagnostics unavailable", String(error.message)))
            }
          />
          <Button
            label="Reconcile LifePilot reminders"
            variant="secondary"
            onPress={() => {
              const work=reconcileReminders(db,tasks);
              setLiveReconciliation(reconciliationStatus(db));
              void work.then(()=>notificationDiagnostics(db))
                .then(items=>setDiagnostics(JSON.stringify(items,null,2)))
                .catch(error=>Alert.alert(isNotificationPending(error)?"Reconciliation pending":"Reconciliation failed",String(error.message)))
                .finally(()=>setLiveReconciliation(reconciliationStatus(db)));
            }}
          />
          {diagnostics ? (
            <View>
              {report?.snapshotConsistent === false ? <Text testID="diagnostics-partial" style={typography.caption}>Partial diagnostics — native scheduling and delivery are unverified. {report.explanation} SQLite task count: {report.sqlite?.taskCount ?? 'unavailable'}. Active operation: {report.queue?.active?.name ?? 'none'}. Last complete snapshot: {report.lastConsistentSnapshot?.capturedAt ?? 'none'}. Retry Inspect for a fresh snapshot.</Text> : null}
              {report?.queue ? <Text testID="diagnostic-queue-state" style={typography.caption}>Queue at {localTime(report.snapshotAt)}: {report.queue.state}; pending mutations: {report.queue.pendingMutations}; pending reads: {report.queue.pendingReads}; active: {report.queue.active?.name ?? 'none'}; wait {report.queue.active?.waitMs ?? 0}ms; execution {report.queue.active?.executionMs ?? 0}ms. Queued: {(report.queue.queued??[]).map((job:any)=>job.name+(job.readOnly?' (read only)':'')).join(', ')||'none'}. This is a captured snapshot; Inspect refreshes it. Timeout does not cancel the underlying operation.</Text> : null}
              {report?.operations ? <Text testID="diagnostic-active-operations" style={typography.caption}>{JSON.stringify(report.operations.active)}</Text> : null}
              {summary ? <View testID="notification-readable-summary" style={{ gap: 8 }}>
                <Text style={typography.subheading}>Scheduling summary</Text>
                <Text style={typography.caption}>Testing override: {report.testingOverride ? 'ON — development intervals' : 'OFF — normal intervals'}. Global mode: {report.settings.mode}.</Text>
                <Text style={typography.caption}>Local day {summary.localDay} · {summary.timezone}. Automatic attempts used: {summary.used}/{summary.limit} (elapsed reservations, not confirmed deliveries). Pending automatic reservations today: {summary.reserved}. Unverified ledger reservations: {summary.unverified}. Ledger-based available slots: {summary.remaining}. Over budget: {summary.overBudget}.</Text>
                <Text testID="diagnostic-reconciliation-state" style={typography.caption}>Snapshot {localTime(report.snapshotAt)}. Reconciliation at capture: {report.reconciliation?.state ?? 'unknown'}. Latest observed reconciliation: {liveReconciliation.state}. Queue operation ID {report.reconciliation?.id ?? 'none'} (not a reconciliation count); reconciliation executions {report.reconciliation?.metrics?.executed ?? 'unknown'}. Wait {report.reconciliation?.waitMs ?? 'unknown'}ms; execution {report.reconciliation?.durationMs ?? 'pending'}ms; settled {localTime(report.reconciliation?.settledAt ?? null)}. {report.reconciliation?.error ?? report.reconciliationFailure ?? ''} Native-only: {summary.inconsistencies.nativeOnly.length}; ledger-only: {summary.inconsistencies.ledgerOnly.length}; mismatched: {summary.inconsistencies.mismatched.length}; stale: {summary.inconsistencies.stale.length}; unclassified: {report.unclassifiedPending}. Presented notifications currently visible: {report.delivered.length} (not a complete delivery history).</Text>
                {summary.legacyUnattributed > 0 ? <Text style={typography.caption}>Historical automatic attempts without dated ledger records: {summary.legacyUnattributed}. Today's historical usage may be incomplete; no counters were reset.</Text> : null}
                <Text style={typography.caption}>Testing state: {report.testingSession.reason} Session began {localTime(report.testingSession.sessionStartedAt)}. Last change {localTime(report.testingSession.changedAt)}.</Text>
                <Button label={taskDetailsVisible ? "Hide task scheduling details" : "Show task scheduling details"} variant="secondary" testID="diagnostic-task-details" onPress={() => setTaskDetailsVisible(!taskDetailsVisible)} />
                {taskDetailsVisible ? summary.tasks.map((task: any) => <Text key={task.reminderId} style={typography.caption}>{tasks.find(t => t.id === task.taskId)?.title ?? task.taskId}: {task.selection} → {task.mode}. Occurrence {task.occurrenceKey}. Original {localTime(task.originalAt)}. Next {localTime(task.next?.at)} ({task.next?.kind ?? 'none'}). Next automatic {localTime(task.automatic?.at)}. Snooze {localTime(task.snoozedUntil)}. {task.reason}</Text>) : null}
              </View> : null}
              <Text testID="native-pending-count" style={typography.caption}>{report?.pending ? String(report.pending.length) : 'Unknown'}</Text>
              {(JSON.parse(diagnostics)?.pending ?? []).map((request: any) => (
                <Text key={request.id} testID={`native-request-${request.id}`} style={typography.caption}>
                  {JSON.stringify({ id: request.id, taskId: request.taskId, occurrenceKey: request.occurrenceKey, at: request.scheduledAt, kind: request.kind })}
                </Text>
              ))}
              <TextInput testID="notification-diagnostics" accessibilityLabel="Native notification diagnostics" multiline editable={false} value={diagnostics} style={{ ...typography.caption, height: 280, color: colors.text, textAlignVertical: "top" }} />
            </View>
          ) : null}
        </Card>
      ) : null}

      <Card muted style={styles.aboutCard}>
        <View style={styles.appIcon}>
          <Ionicons name="navigate" size={22} color={colors.white} />
        </View>
        <Text style={typography.subheading}>LifePilot</Text>
        <Text style={typography.caption}>LifePilot · On this device</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  notificationCard: { gap: spacing.sm, marginBottom: spacing.lg },
  profileCard: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  profileText: { flex: 1, gap: spacing.xs },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  group: { padding: 0, overflow: "hidden" },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: 64 },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
  },
  settingIcon: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  settingText: { flex: 1, gap: spacing.xs },
  aboutCard: {
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xxl,
    padding: spacing.xl,
  },
  appIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
});
