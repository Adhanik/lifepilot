import { TextStyle } from 'react-native';
import { colors } from './colors';

export const typography: Record<string, TextStyle> = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8, color: colors.text },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5, color: colors.text },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.2, color: colors.text },
  subheading: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  body: { fontSize: 16, lineHeight: 24, color: colors.text },
  bodySmall: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: '500', color: colors.textSecondary },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: colors.textSecondary },
};
