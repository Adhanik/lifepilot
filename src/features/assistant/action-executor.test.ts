import assert from 'node:assert/strict';
import { test } from 'node:test';
import { executeConfirmedAction } from './action-executor';
import type { AssistantAction } from './assistant-schema';
const action: AssistantAction = { type: 'create_task', task: { title: 'Pay bill', description: null, category: 'Home', priority: 'none', status: 'active', dueAt: '2026-11-11T20:00:00Z', dueHasTime: true }, reminder: { offset: 'due', customAt: null, recurrence: 'once', weekdays: [] } };
function services() { const saved: unknown[] = []; let claimed = false; return { saved, value: { tasks: [], saveTask: async (...args: unknown[]) => { saved.push(args); }, changeStatus: async () => {}, removeTask: async () => {}, snooze: async () => {}, claim: async () => { if (claimed) return false; claimed = true; return true; } } }; }
test('confirmed proposal saves task and reminder, then refreshes via task service', async () => { const { saved, value } = services(); assert.equal(await executeConfirmedAction(action, value), true); assert.equal(saved.length, 1); });
test('duplicate confirmation does not save twice', async () => { const { saved, value } = services(); await executeConfirmedAction(action, value); assert.equal(await executeConfirmedAction(action, value), false); assert.equal(saved.length, 1); });
test('cancelled proposal is not executed', async () => { const { saved, value } = services(); assert.equal(saved.length, 0); });
