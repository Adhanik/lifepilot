import type { FollowupMode, FollowupSettings } from './followup-policy';
import { nextAutomaticFollowup } from './followup-policy';
import type { Reminder } from './reminder-model';
import type { StoredOccurrence, NotificationPlan } from './followup-repository';
import type { FollowupRequest } from './followup-engine';
export function modeExplanation(value: FollowupMode | null, settings: FollowupSettings, interval?: number | null, accelerated = false): string {
  const mode = value ?? settings.mode;
  const duration = (n: number) => n % 60 === 0 ? `${n / 60} hour${n === 60 ? '' : 's'}` : `${n} minute${n === 1 ? '' : 's'}`;
  const first = accelerated ? 1 : settings.balancedIntervalMinutes;
  const subsequent = accelerated ? 2 : interval ?? settings.persistentIntervalMinutes;
  const behavior = mode === 'gentle' ? 'Reminds you once, with no automatic follow-ups.' : mode === 'balanced' ? `Sends one automatic follow-up after ${duration(first)} if unfinished.` : `Follows up after ${duration(first)}, then every ${duration(subsequent)} while unfinished.`;
  return `${value === null ? `Uses your Settings — currently ${mode[0].toUpperCase() + mode.slice(1)}. ` : ''}${behavior}${accelerated ? ' Development testing intervals are active.' : ''}`;
}
export function schedulingOverview(reminders: Reminder[], occurrences: StoredOccurrence[], plans: NotificationPlan[], native: FollowupRequest[], settings: FollowupSettings, permission: boolean, now = new Date(), accelerated = false) {
  const timezone = settings.quietHours.timezone;
  const day = (at: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(at));
  const today = day(now.toISOString());
  const nativeOnly=native.filter(r=>!plans.some(p=>p.identifier===r.identifier)).map(r=>r.identifier);
  const ledgerOnly=plans.filter(p=>['planned','scheduled','failed'].includes(p.state)&&Date.parse(p.at)>now.getTime()&&!native.some(r=>r.identifier===p.identifier)).map(p=>p.identifier);
  const mismatched=native.filter(r=>{const p=plans.find(p=>p.identifier===r.identifier);return p&&(p.at!==r.at||p.reminderId!==r.reminderId||p.occurrenceKey!==r.occurrenceKey||p.kind!==r.kind||!['scheduled','planned'].includes(p.state));}).map(r=>r.identifier);
  const stale=native.filter(r=>{const reminder=reminders.find(m=>m.id===r.reminderId);const occurrence=occurrences.find(o=>o.reminderId===r.reminderId&&o.key===r.occurrenceKey);return !reminder||reminder.taskId!==r.taskId||reminder.occurrenceKey!==r.occurrenceKey||(reminder.policyGeneration??1)!==r.generation||occurrence?.status!=='pending';}).map(r=>r.identifier);
  const future = native.filter(r => Date.parse(r.at) > now.getTime());
  const accounting = (date: string) => {
    const used = plans.filter(p => p.kind === 'automatic' && p.state === 'elapsed' && day(p.at) === date).length;
    const reserved = future.filter(p => p.kind === 'automatic' && day(p.at) === date).length;
    const unverified = plans.filter(p => p.kind === 'automatic' && ['planned','scheduled','failed'].includes(p.state) && Date.parse(p.at) > now.getTime() && day(p.at) === date && !future.some(r => r.identifier === p.identifier)).length;
    return { used, reserved, unverified, remaining: Math.max(0, settings.dailyNotificationLimit-used-reserved-unverified), overBudget: Math.max(0, used+reserved+unverified-settings.dailyNotificationLimit) };
  };
  const legacyUnattributed = occurrences.reduce((n,o) => n + Math.max(0, o.automaticDelivered-plans.filter(p => p.reminderId === o.reminderId && p.occurrenceKey === o.key && p.kind === 'automatic' && p.state === 'elapsed').length), 0);
  return { inconsistencies:{nativeOnly,ledgerOnly,mismatched,stale}, timezone, localDay: today, limit: settings.dailyNotificationLimit, ...accounting(today), legacyUnattributed,
    tasks: reminders.map(reminder => {
      const occurrence = occurrences.find(o => o.reminderId === reminder.id && o.key === reminder.occurrenceKey);
      const mode = reminder.followupMode ?? settings.mode;
      const requests = permission && occurrence?.status === 'pending' ? future.filter(r => r.reminderId === reminder.id && r.occurrenceKey === occurrence.key && r.generation === (reminder.policyGeneration ?? 1)).sort((a,b) => a.at.localeCompare(b.at)) : [];
      const next = requests[0] ?? null, automatic = requests.find(r => r.kind === 'automatic') ?? null;
      let reason = '';
      if (!permission) reason = 'Notifications are disabled.';
      else if (!occurrence) reason = 'Occurrence identity is not initialized; reconcile to verify scheduling.';
      else if (occurrence.status === 'completed') reason = 'This occurrence is complete.';
      else if (mode === 'gentle') reason = 'Gentle mode has no automatic follow-ups.';
      else if (mode === 'balanced' && occurrence.automaticDelivered >= 1) reason = 'The single Balanced follow-up has already elapsed; delivery is not confirmed.';
      else if (!automatic) {
        const own = plans.filter(p => p.reminderId === reminder.id && p.occurrenceKey === occurrence.key);
        const candidate = nextAutomaticFollowup({ initialAt: occurrence.snoozedUntil ?? occurrence.lastDeliveryAt ?? occurrence.scheduledAt, now: now.toISOString(), completed: false, automaticDelivered: occurrence.automaticDelivered, deliveredToday: 0 }, settings, { mode, intervalMinutes: accelerated ? 2 : reminder.followupIntervalMinutes });
        const budgetDay = candidate ? day(candidate.toISOString()) : today;
        const budget = accounting(budgetDay);
        if (own.some(p => p.state === 'failed' && Date.parse(p.at) > now.getTime())) reason = 'Native scheduling failed or capacity was unavailable; reconcile to retry.';
        else if (budget.used >= settings.dailyNotificationLimit) reason = `Daily automatic follow-up limit reached for ${budgetDay}.`;
        else if (budget.remaining === 0) reason = `Automatic follow-up allowance is reserved for other reminders on ${budgetDay}.`;
        else if (future.some(r => r.reminderId === reminder.id && (r.occurrenceKey !== occurrence.key || r.generation !== (reminder.policyGeneration ?? 1)))) reason = 'Only stale notification identities were found; reconcile to verify the current occurrence.';
        else if(now.getTime()-Date.parse(occurrence.scheduledAt)>24*3600000) reason = 'Older occurrences share 20% of the daily allowance, with at most one automatic attempt each per day. No verified request is queued.';
        else reason = 'No verified automatic request is queued. Reconcile and inspect diagnostics; the cause is not established.';
      }
      return { taskId: reminder.taskId, reminderId: reminder.id, selection: reminder.followupMode ?? 'default', mode, occurrenceKey: occurrence?.key ?? reminder.occurrenceKey ?? null, originalAt: occurrence?.scheduledAt ?? reminder.nextAt, snoozedUntil: occurrence?.snoozedUntil ?? null, next, automatic, reason };
    }) };
}

/** Ledger-only diagnostics deliberately do not infer native presence or delivery. */
export function partialLedgerAccounting(plans: NotificationPlan[], settings: FollowupSettings, now = new Date()) {
  const day = (at: string) => new Intl.DateTimeFormat('en-CA', {timeZone: settings.quietHours.timezone}).format(new Date(at));
  const localDay = day(now.toISOString());
  const today = plans.filter(p => p.kind === 'automatic' && day(p.at) === localDay);
  return {localDay,
    elapsedAutomaticReservations: today.filter(p => p.state === 'elapsed').length,
    futureAutomaticLedgerReservations: today.filter(p => ['planned','scheduled','failed'].includes(p.state) && Date.parse(p.at) > now.getTime()).length,
    elapsedTimeUnreconciledReservations: today.filter(p => ['planned','scheduled','failed'].includes(p.state) && Date.parse(p.at) <= now.getTime()).length,
    deliveryConfirmed: false, nativePendingVerified: false, availableSlots: null};
}
