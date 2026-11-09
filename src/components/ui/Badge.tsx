import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, typography } from '@/theme';

type BadgeProps = {
  label: string;
  tone?: 'neutral' | 'green' | 'orange';
};

export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  return (
    <View style={[styles.badge, tone === 'green' && styles.green, tone === 'orange' && styles.orange]}>
      <Text style={[styles.text, tone === 'green' && styles.greenText, tone === 'orange' && styles.orangeText]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  green: { backgroundColor: colors.primarySoft },
  orange: { backgroundColor: colors.accentSoft },
  text: { ...typography.caption, fontSize: 11, fontWeight: '600' },
  greenText: { color: colors.primary },
  orangeText: { color: colors.accent },
});
