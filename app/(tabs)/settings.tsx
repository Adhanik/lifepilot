import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, Card, Screen } from '@/components/ui';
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
        <Text style={typography.caption}>Version 1.0.0 · Milestone 1</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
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
