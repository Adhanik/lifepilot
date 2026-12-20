import { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { useTasks } from '@/features/tasks/TaskContext';
import { typography } from '@/theme';
import type { FollowupMode } from '../followup-policy';
import { isFollowupTestEnabled, subscribeFollowupTest } from '../development-followup';
import { modeExplanation } from '../followup-presentation';
export function FollowupModeExplanation({ value, interval }: { value: FollowupMode | null; interval?: number | null }) {
  const { followupSettings } = useTasks();
  const accelerated = useSyncExternalStore(subscribeFollowupTest, isFollowupTestEnabled, () => false);
  return <View style={{ gap: 4 }}><Text testID="followup-mode-explanation" style={typography.caption}>{modeExplanation(value, followupSettings, interval, accelerated)}</Text><Text style={typography.caption}>Automatic follow-ups respect quiet hours and the shared daily allowance, with at least {accelerated ? '15 seconds (testing)' : '5 minutes'} between tasks. After 24 hours overdue, eligible occurrences receive at most one per day and share 20% of the allowance. Initial reminders and manual snoozes keep your chosen time.</Text></View>;
}
