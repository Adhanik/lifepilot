import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, Card, Screen, SectionHeader } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';

const intentions = [
  { title: 'Plan a weekend outdoors', note: 'Make time to recharge.', icon: 'trail-sign-outline', tone: 'green' as const },
  { title: 'Learn a new recipe', note: 'Something simple for a weeknight.', icon: 'restaurant-outline', tone: 'orange' as const },
  { title: 'Reconnect with an old friend', note: 'No schedule needed yet.', icon: 'people-outline', tone: 'green' as const },
] as const;

export default function InboxScreen() {
  return (
    <Screen eyebrow="A HOME FOR POSSIBILITIES" title="Life Inbox" description="Not everything needs a deadline. Keep intentions here until the time feels right.">
      <Card muted style={styles.captureCard}>
        <View style={styles.captureIcon}>
          <Ionicons name="add" size={24} color={colors.primary} />
        </View>
        <View style={styles.captureText}>
          <Text style={typography.subheading}>What’s on your mind?</Text>
          <Text style={typography.bodySmall}>Capture will be available soon.</Text>
        </View>
      </Card>

      <View style={styles.section}>
        <SectionHeader title="Unscheduled intentions" detail="3 ideas" />
        <View style={styles.list}>
          {intentions.map((item) => (
            <Card key={item.title}>
              <View style={styles.intentionRow}>
                <View style={styles.intentionIcon}>
                  <Ionicons name={item.icon} size={22} color={colors.primary} />
                </View>
                <View style={styles.intentionContent}>
                  <Text style={typography.subheading}>{item.title}</Text>
                  <Text style={[typography.bodySmall, styles.note]}>{item.note}</Text>
                  <Badge label="SOMEDAY" tone={item.tone} />
                </View>
              </View>
            </Card>
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <Ionicons name="leaf-outline" size={20} color={colors.primary} />
        <Text style={[typography.caption, styles.footerText]}>Sample intentions only. Your personal Life Inbox arrives with local persistence.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  captureCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderStyle: 'dashed', borderWidth: 1, borderColor: colors.border },
  captureIcon: { width: 44, height: 44, borderRadius: radii.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  captureText: { flex: 1, gap: spacing.xs },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  list: { gap: spacing.md },
  intentionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  intentionIcon: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  intentionContent: { flex: 1, gap: spacing.xs },
  note: { marginBottom: spacing.sm },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xxl, paddingHorizontal: spacing.sm },
  footerText: { flex: 1 },
});
