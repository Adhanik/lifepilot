import { PropsWithChildren } from 'react';
import { StyleSheet, View, ViewStyle, ViewProps } from 'react-native';
import { colors, radii, spacing } from '@/theme';

type CardProps = PropsWithChildren<ViewProps & {
  muted?: boolean;
  style?: ViewStyle;
}>;

export function Card({ children, muted = false, style, ...props }: CardProps) {
  return (
    <View {...props} style={[styles.card, muted && styles.muted, style]}>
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
