import { FollowupModeExplanation } from './FollowupModeExplanation';
import { Pressable, Text, View } from 'react-native';
import type { FollowupMode } from '../followup-policy';
import { colors, typography } from '@/theme';
export function FollowupModeSelector({ value, onChange }: { value: FollowupMode | null; onChange: (value: FollowupMode | null) => void }) {
  return <View style={{ gap: 8 }}>
    <Text style={typography.caption}>Follow-up mode</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {(['default', 'gentle', 'balanced', 'persistent'] as const).map(mode => <Pressable key={mode}
        testID={`quick-followup-${mode}`} accessibilityRole="radio" accessibilityState={{ selected: (value ?? 'default') === mode }}
        onPress={() => onChange(mode === 'default' ? null : mode)}
        style={{ minHeight: 44, padding: 12, borderRadius: 22, backgroundColor: (value ?? 'default') === mode ? colors.primarySoft : colors.surface }}>
        <Text style={typography.bodySmall}>{mode[0].toUpperCase() + mode.slice(1)}</Text>
      </Pressable>)}
    </View>
    <FollowupModeExplanation value={value} />
  </View>;
}
