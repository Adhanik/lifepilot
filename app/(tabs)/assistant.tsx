import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, Card, Screen } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';

export default function AssistantScreen() {
  return (
    <Screen eyebrow="YOUR PERSONAL COPILOT" title="Assistant" description="A thoughtful second set of hands for the things you want to get done.">
      <Card muted style={styles.hero}>
        <View style={styles.sparkleWrap}>
          <Ionicons name="sparkles" size={30} color={colors.primary} />
        </View>
        <Badge label="COMING IN A FUTURE MILESTONE" tone="green" />
        <Text style={styles.heroTitle}>Less mental load.{"\n"}More follow-through.</Text>
        <Text style={[typography.body, styles.heroText]}>Soon, you’ll be able to capture tasks, check progress, and find clarity through a simple conversation.</Text>
      </Card>

      <View style={styles.section}>
        <Text style={typography.label}>HOW LIFEPILOT WILL HELP</Text>
        <Card style={styles.capability}>
          <Ionicons name="create-outline" size={22} color={colors.primary} />
          <View style={styles.capabilityText}>
            <Text style={typography.subheading}>Capture naturally</Text>
            <Text style={typography.bodySmall}>Turn everyday language into clear next steps.</Text>
          </View>
        </Card>
        <Card style={styles.capability}>
          <Ionicons name="checkmark-done-outline" size={22} color={colors.primary} />
          <View style={styles.capabilityText}>
            <Text style={typography.subheading}>Stay in control</Text>
            <Text style={typography.bodySmall}>Review significant changes before they happen.</Text>
          </View>
        </Card>
        <Card style={styles.capability}>
          <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
          <View style={styles.capabilityText}>
            <Text style={typography.subheading}>Protect your privacy</Text>
            <Text style={typography.bodySmall}>Inspect and manage what the assistant remembers.</Text>
          </View>
        </Card>
      </View>

      <Card style={styles.statusCard}>
        <View style={styles.statusDot} />
        <Text style={[typography.caption, styles.statusText]}>AI is not connected. No messages or personal data are being sent.</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'flex-start', gap: spacing.lg, padding: spacing.xl },
  sparkleWrap: { width: 60, height: 60, borderRadius: radii.lg, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { ...typography.display, fontSize: 28, lineHeight: 34 },
  heroText: { color: colors.textSecondary },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  capability: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  capabilityText: { flex: 1, gap: spacing.xs },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xxl, padding: spacing.md },
  statusDot: { width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.textTertiary },
  statusText: { flex: 1 },
});
