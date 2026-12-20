import type { FollowupSettings } from './followup-policy';
// In-memory only: never writes normal preferences; a new process starts disabled.
let accelerated = false;
const sessionStartedAt = new Date().toISOString();
let changedAt = sessionStartedAt;
let reason = 'Disabled at JavaScript session initialization. Process restart, Expo reload and module reload cannot be distinguished; earlier state is unavailable.';
const listeners = new Set<() => void>();
export function subscribeFollowupTest(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function followupTestStatus() { return { enabled: isFollowupTestEnabled(), sessionStartedAt, changedAt, reason }; }
function developmentBuild() { return typeof __DEV__ !== 'undefined' && __DEV__; }
export function isFollowupTestEnabled() { return developmentBuild() && accelerated; }
export function setFollowupTestEnabled(enabled: boolean) { accelerated = developmentBuild() && enabled; changedAt = new Date().toISOString(); reason = developmentBuild() ? (enabled ? 'Explicitly enabled in this JavaScript session.' : 'Explicitly disabled in this JavaScript session.') : 'Development testing is unavailable in this build.'; listeners.forEach(listener => listener()); }
export function effectiveFollowupSettings(settings: FollowupSettings): FollowupSettings {
  return isFollowupTestEnabled() ? { ...settings, balancedIntervalMinutes: 1, persistentIntervalMinutes: 2 } : settings;
}
