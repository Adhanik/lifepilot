import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followupTestDatabase } from './followup-test-database';
import { claimNotificationEvent, completeStoredOccurrence, ensureOccurrence, getFollowupSettings, getOccurrence, saveFollowupSettings } from './followup-repository';
import { defaultFollowupSettings } from './followup-policy';

test('settings persist and occurrences preserve identity across reads', async () => {
  const { db, occurrences } = followupTestDatabase();
  assert.equal((await getFollowupSettings(db)).mode, 'balanced');
  const settings = { ...defaultFollowupSettings, mode: 'persistent' as const, dailyNotificationLimit: 2 };
  await saveFollowupSettings(db, settings);
  assert.deepEqual(await getFollowupSettings(db), settings);
  const first = await ensureOccurrence(db, 'r1', '2026-11-14T09:00:00.000Z', '2026-11-14T09:00:00.000Z', '2026-11-13T09:00:00.000Z');
  const again = await ensureOccurrence(db, 'r1', first.key, first.scheduledAt, '2026-11-14T09:00:00.000Z');
  assert.equal(first.id, again.id);
  assert.equal(occurrences.size, 1);
});

test('completion and notification action claims are idempotent', async () => {
  const { db, events } = followupTestDatabase();
  const occurrence = await ensureOccurrence(db, 'r1', 'key', '2026-11-14T09:00:00.000Z', 'now');
  assert.equal(await completeStoredOccurrence(db, occurrence.id, 'done'), true);
  assert.equal(await completeStoredOccurrence(db, occurrence.id, 'later'), false);
  assert.equal((await getOccurrence(db, 'r1', 'key'))?.status, 'completed');
  assert.equal(await claimNotificationEvent(db, 'request', 'complete', 'task', 'r1', 'key', 'now'), true);
  assert.equal(await claimNotificationEvent(db, 'request', 'complete', 'task', 'r1', 'key', 'later'), false);
  assert.equal(events.size, 1);
});
