import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addFollowupPolicies } from './008_followup_policies';

test('follow-up migration is additive and preserves existing reminder rows', () => {
  assert.match(addFollowupPolicies, /CREATE TABLE app_settings/);
  assert.match(addFollowupPolicies, /CREATE TABLE reminder_occurrences/);
  assert.match(addFollowupPolicies, /CREATE TABLE notification_events/);
  assert.match(addFollowupPolicies, /CREATE TABLE followup_suggestions/);
  assert.match(addFollowupPolicies, /followup_mode TEXT\s+CHECK \(followup_mode IS NULL/);
  assert.match(addFollowupPolicies, /UNIQUE \(reminder_id, occurrence_key\)/);
  assert.match(addFollowupPolicies, /PRIMARY KEY \(request_id, action_identifier\)/);
  assert.doesNotMatch(addFollowupPolicies, /DROP TABLE|DELETE FROM reminders|UPDATE reminders/);
});
