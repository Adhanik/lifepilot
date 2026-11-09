import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, Card, Screen, SectionHeader } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';

const focusItems = [
  { title: 'Review weekly priorities', meta: 'Today · Personal', status: 'Planned', tone: 'green' as const },
  { title: 'Book annual check-up', meta: 'Due Friday · Health', status: 'Deadline', tone: 'orange' as const },
];

export default function HomeScreen() {
  return (
    <Screen eyebrow="YOUR DAY, AT A GLANCE" title="Good morning." description="A little clarity goes a long way. Here’s what deserves your attention.">
      <Card muted style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <View style={styles.pilotMark}>
            <Ionicons name="navigate" size={22} color={colors.primary} />
          </View>
          <Badge label="APP PREVIEW" tone="green" />
        </View>
        <Text style={styles.summaryTitle}>Make space for what matters.</Text>
        <Text style={styles.summaryText}>Your tasks, routines, and follow-ups will come together here.</Text>
        <View style={styles.summaryStats}>
          <View><Text style={styles.statNumber}>02</Text><Text style={styles.statLabel}>IN FOCUS</Text></View>
          <View style={styles.statDivider} />
          <View><Text style={styles.statNumber}>01</Text><Text style={styles.statLabel}>ROUTINE</Text></View>
          <View style={styles.statDivider} />
          <View><Text style={styles.statNumber}>00</Text><Text style={styles.statLabel}>FOLLOW-UPS</Text></View>
        </View>
      </Card>

      <View style={styles.section}>
        <SectionHeader title="Today’s focus" detail="2 items" />
        <View style={styles.list}>
          {focusItems.map((item) => (
            <Card key={item.title}>
              <View style={styles.itemRow}>
                <View style={styles.itemCheck} />
                <View style={styles.itemContent}>
                  <Text style={typography.subheading}>{item.title}</Text>
                  <Text style={[typography.bodySmall, styles.itemMeta]}>{item.meta}</Text>
                  <Badge label={item.status} tone={item.tone} />
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
              </View>
            </Card>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Daily rhythm" />
        <Card style={styles.routineCard}>
          <View style={styles.routineIcon}>
            <Ionicons name="sunny-outline" size={24} color={colors.accent} />
          </View>
          <View style={styles.routineContent}>
            <Text style={typography.subheading}>Morning reset</Text>
            <Text style={typography.bodySmall}>A quiet moment to plan your day.</Text>
          </View>
          <Badge label="ROUTINE" />
        </Card>
      </View>

      <View style={styles.previewNote}>
        <Ionicons name="information-circle-outline" size={18} color={colors.textSecondary} />
        <Text style={styles.previewText}>Sample content illustrates the product direction. Task creation and persistence arrive in a future milestone.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryCard: { padding: spacing.xl, gap: spacing.md },
  summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pilotMark: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  summaryTitle: { ...typography.heading, fontSize: 24, lineHeight: 30, maxWidth: 280, marginTop: spacing.sm },
  summaryText: { ...typography.body, color: colors.textSecondary },
  summaryStats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.lg, marginTop: spacing.sm },
  statNumber: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.primary },
  statLabel: { ...typography.label, fontSize: 9, marginTop: spacing.xs },
  statDivider: { width: 1, height: 32, backgroundColor: colors.border },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  list: { gap: spacing.md },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemCheck: { width: 22, height: 22, borderRadius: radii.pill, borderWidth: 1.5, borderColor: colors.border },
  itemContent: { flex: 1, gap: spacing.xs },
  itemMeta: { marginBottom: spacing.sm },
  routineCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  routineIcon: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  routineContent: { flex: 1, gap: spacing.xs },
  previewNote: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.xxl, paddingHorizontal: spacing.sm },
  previewText: { ...typography.caption, flex: 1 },
});
