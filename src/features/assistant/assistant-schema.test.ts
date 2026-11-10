import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assistantResponseSchema } from './assistant-schema';

test('valid task proposal requires explicit confirmation action', () => {
  const response = assistantResponseSchema.parse({ type: 'proposal', message: 'Create this task?', action: { type: 'create_task', task: { title: 'Pay bill', description: null, category: 'Home', priority: 'none', status: 'active', dueAt: '2026-06-02T15:00:00.000Z', dueHasTime: true }, reminder: { offset: 'due', customAt: null, recurrence: 'once', weekdays: [] } } });
  assert.equal(response.type, 'proposal');
});
test('malicious arbitrary commands are rejected', () => {
  assert.equal(assistantResponseSchema.safeParse({ type: 'proposal', message: 'Run', action: { type: 'execute_sql', sql: 'DROP TABLE tasks' } }).success, false);
});
test('unknown task fields and invalid dates are rejected', () => {
  assert.equal(assistantResponseSchema.safeParse({ type: 'proposal', message: 'Bad', action: { type: 'create_task', task: { title: 'Task', priority: 'none', status: 'active', dueAt: 'tomorrow' } } }).success, false);
});
test('clarification carries no executable action', () => {
  assert.equal(assistantResponseSchema.safeParse({ type: 'clarification', message: 'Which Friday?', action: { type: 'delete_task', taskId: '1' } }).success, false);
});
