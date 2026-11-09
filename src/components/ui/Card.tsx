import { PropsWithChildren } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radii, spacing } from '@/theme';

type CardProps = PropsWithChildren<{
  muted?: boolean;
  style?: ViewStyle;
}>;

export function Card({ children, muted = false, style }: CardProps) {
  return (
    <View style={[styles.card, muted && styles.muted, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderCurve: 'continuous',
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
  },
  muted: { backgroundColor: colors.surfaceMuted, borderColor: 'transparent' },
});
