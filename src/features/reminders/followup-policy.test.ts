import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjustForQuietHours, defaultFollowupSettings, FollowupOccurrence, nextAutomaticFollowup } from './followup-policy';

const quietUTC = { start: '22:00', end: '08:00', timezone: 'UTC' };
const settings = { ...defaultFollowupSettings, quietHours: quietUTC };
const occurrence: FollowupOccurrence = { initialAt: '2026-11-14T09:00:00Z', now: '2026-11-14T09:00:00Z', completed: false, automaticDelivered: 0, deliveredToday: 1 };

test('gentle has no automatic follow-up but balanced has exactly one', () => {
  assert.equal(nextAutomaticFollowup(occurrence, { ...settings, mode: 'gentle' }), null);
  const first = nextAutomaticFollowup(occurrence, settings);
  assert.equal(first?.toISOString(), '2026-11-14T10:00:00.000Z');
  assert.equal(nextAutomaticFollowup({ ...occurrence, automaticDelivered: 1 }, settings), null);
});

test('completion and per-task gentle override suppress automatic follow-ups', () => {
  assert.equal(nextAutomaticFollowup({ ...occurrence, completed: true }, { ...settings, mode: 'persistent' }), null);
  assert.equal(nextAutomaticFollowup(occurrence, { ...settings, mode: 'persistent' }, { mode: 'gentle' }), null);
});

test('persistent limit includes initial and automatic notifications, not manual snoozes', () => {
  const persistent = { ...settings, mode: 'persistent' as const, persistentIntervalMinutes: 60, dailyNotificationLimit: 3 };
  assert.equal(nextAutomaticFollowup(occurrence, persistent)?.toISOString(), '2026-11-14T10:00:00.000Z');
  assert.equal(nextAutomaticFollowup({ ...occurrence, deliveredToday: 3 }, persistent), null);
  assert.equal(nextAutomaticFollowup({ ...occurrence, deliveredToday: 0 }, persistent)?.toISOString(), '2026-11-14T10:00:00.000Z');
});

test('daily delivery resets on the next local day without carrying a backlog', () => {
  const persistent = { ...settings, mode: 'persistent' as const, dailyNotificationLimit: 1 };
  const late = { ...occurrence, now: '2026-11-15T12:00:00Z', deliveredToday: 0 };
  assert.equal(nextAutomaticFollowup(late, persistent)?.toISOString(), '2026-11-15T14:00:00.000Z');
});

test('overnight and same-day quiet hours defer once to their end', () => {
  assert.equal(adjustForQuietHours(new Date('2026-11-14T23:00:00Z'), quietUTC).toISOString(), '2026-11-15T08:00:00.000Z');
  assert.equal(adjustForQuietHours(new Date('2026-11-14T07:00:00Z'), quietUTC).toISOString(), '2026-11-14T08:00:00.000Z');
  assert.equal(adjustForQuietHours(new Date('2026-11-14T12:00:00Z'), { ...quietUTC, start: '10:00', end: '14:00' }).toISOString(), '2026-11-14T14:00:00.000Z');
  const result = nextAutomaticFollowup({ ...occurrence, now: '2026-11-14T23:00:00Z' }, settings);
  assert.equal(result?.toISOString(), '2026-11-15T08:00:00.000Z');
});

test('disabled quiet hours and invalid values are explicit', () => {
  const now = new Date('2026-11-14T23:00:00Z');
  assert.equal(adjustForQuietHours(now, { ...quietUTC, start: '00:00', end: '00:00' }), now);
  assert.throws(() => adjustForQuietHours(now, { ...quietUTC, start: '25:00' }), /HH:MM/);
});

test('timezone conversion respects DST transitions', () => {
  const newYork = { start: '01:30', end: '03:30', timezone: 'America/New_York' };
  assert.equal(adjustForQuietHours(new Date('2026-03-08T06:30:00Z'), newYork).toISOString(), '2026-03-08T07:30:00.000Z');
  assert.equal(adjustForQuietHours(new Date('2026-03-08T07:00:00Z'), newYork).toISOString(), '2026-03-08T07:30:00.000Z');
  assert.equal(adjustForQuietHours(new Date('2026-11-01T05:30:00Z'), { ...newYork, end: '01:45' }).toISOString(), '2026-11-01T05:45:00.000Z');
});
