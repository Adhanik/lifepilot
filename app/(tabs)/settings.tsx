import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View, Linking } from 'react-native';
import { useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { useTasks } from '@/features/tasks/TaskContext';
import { reconcileReminders } from '@/features/reminders/notification-service';
import { getNotificationPermission, notificationDiagnostics, lastNotificationActionDiagnostics } from '@/features/reminders/notification-service';
import { Badge, Button, Card, Screen } from '@/components/ui';
import { FollowupSettingsCard } from '@/features/reminders/components/FollowupSettingsCard';
import { colors, radii, spacing, typography } from '@/theme';

const sections = [
  {
    title: 'YOUR EXPERIENCE',
    items: [
      { icon: 'sunny-outline', title: 'Morning briefing', detail: 'Configure your daily overview' },
      { icon: 'moon-outline', title: 'Evening briefing', detail: 'Reflect and prepare for tomorrow' },
    ],
  },
  {
    title: 'DATA & PRIVACY',
    items: [
      { icon: 'sparkles-outline', title: 'Assistant memory', detail: 'Inspect, edit, and delete memories' },
      { icon: 'shield-checkmark-outline', title: 'Privacy & account', detail: 'Account controls and your data' },
    ],
  },
] as const;

export default function SettingsScreen() {
  const [diagnostics, setDiagnostics] = useState('');
  const [permission, setPermission] = useState('Checking…');
  const db = useSQLiteContext();
  const { tasks, followupSettings, updateFollowupSettings } = useTasks();
  useEffect(() => { void getNotificationPermission().then((result) => setPermission(result.granted ? 'Enabled' : 'Not enabled')); }, []);
  return (
    <Screen eyebrow="MAKE IT YOURS" title="Settings" description="LifePilot should fit your life, not the other way around.">
      <Card muted style={styles.profileCard}>
        <View style={styles.avatar}>
          <Ionicons name="person-outline" size={26} color={colors.primary} />
        </View>
        <View style={styles.profileText}>
          <Text style={typography.subheading}>Local preview</Text>
          <Text style={typography.bodySmall}>No account connected</Text>
        </View>
        <Badge label="OFFLINE" />
      </Card>

      <FollowupSettingsCard settings={followupSettings} onSave={updateFollowupSettings} />

      <Card muted style={styles.notificationCard}>
        <Text style={typography.subheading}>Notifications</Text>
        <Text style={typography.bodySmall}>Local reminders stay on this device. No remote push service is used.</Text>
        <Text style={[typography.subheading, { color: colors.primary }]}>{permission}</Text>
        {permission !== 'Enabled' ? <Button label="Open iPhone Settings" variant="secondary" onPress={() => void Linking.openSettings()} /> : null}
      </Card>

      {__DEV__ ? <Card style={styles.notificationCard}><Text style={typography.subheading}>Reminder diagnostics</Text><Text style={typography.caption}>Development only. Inspect pending and delivered identifiers, triggers, and persisted task state.</Text><Button label="Inspect last notification action" variant="secondary" onPress={() => void lastNotificationActionDiagnostics().then((item) => setDiagnostics(JSON.stringify(item, null, 2)))} /><Button label="Inspect all notifications" variant="secondary" onPress={() => void notificationDiagnostics(db).then((items) => setDiagnostics(JSON.stringify(items, null, 2)))} /><Button label="Reconcile LifePilot reminders" variant="secondary" onPress={() => void reconcileReminders(db, tasks).then(() => notificationDiagnostics(db)).then((items) => setDiagnostics(JSON.stringify(items, null, 2)))} />{diagnostics ? <Text selectable style={typography.caption}>{diagnostics}</Text> : null}</Card> : null}

      {sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={typography.label}>{section.title}</Text>
          <Card style={styles.group}>
            {section.items.map((item, index) => (
              <View key={item.title}>
                {index > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.settingRow}>
                  <View style={styles.settingIcon}>
                    <Ionicons name={item.icon} size={21} color={colors.primary} />
                  </View>
                  <View style={styles.settingText}>
                    <Text style={typography.subheading}>{item.title}</Text>
                    <Text style={typography.caption}>{item.detail}</Text>
                  </View>
                  <Badge label="SOON" />
                </View>
              </View>
            ))}
          </Card>
        </View>
      ))}

      <Card muted style={styles.aboutCard}>
        <View style={styles.appIcon}>
          <Ionicons name="navigate" size={22} color={colors.white} />
        </View>
        <Text style={typography.subheading}>LifePilot</Text>
        <Text style={typography.caption}>Version 1.0.0 · Milestone 3</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  notificationCard: { gap: spacing.sm, marginBottom: spacing.lg },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 48, height: 48, borderRadius: radii.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  profileText: { flex: 1, gap: spacing.xs },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  group: { padding: 0, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: 64 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  settingIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  settingText: { flex: 1, gap: spacing.xs },
  aboutCard: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.xxl, padding: spacing.xl },
  appIcon: { width: 48, height: 48, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
});
