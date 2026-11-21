import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleAssistantMessage } from './assistant-flow';
import type { Task } from '@/features/tasks/task-model';
import { detectNameAmbiguity, extractCandidateNames, formatNameAmbiguityMessage } from './intent-ambiguity';
import { resolveTaskDraft } from './task-draft';

const now = new Date(2026, 10, 11, 10, 0); // November 11, 2026, 10:00 AM

function makeTask(id: string, title: string, dueAt: string | null = null): Task {
  return {
    id, title, description: null, category: null, priority: 'none', status: 'active',
    dueAt, dueHasTime: !!dueAt, createdAt: '', updatedAt: '',
    completedAt: null, deletedAt: null, revision: 1,
  };
}

function proposalDueHour(result: ReturnType<typeof handleAssistantMessage>): number {
  if (result?.response.type === 'proposal' && result.response.action.type === 'create_task') {
    return new Date(result.response.action.task.dueAt!).getHours();
  }
  assert.fail('Expected a create_task proposal');
}

function proposalDueDate(result: ReturnType<typeof handleAssistantMessage>): Date {
  if (result?.response.type === 'proposal' && result.response.action.type === 'create_task') {
    return new Date(result.response.action.task.dueAt!);
  }
  assert.fail('Expected a create_task proposal');
}

// -------- Date-range parsing: "in N days / weeks / months" --------

test('"in 2 days" produces a draft asking for time, not a proposal at current time', () => {
  const result = handleAssistantMessage('Remind me to submit report in 2 days', null, [], {}, now);
  assert.ok(result !== null);
  assert.equal(result!.response.type, 'clarification');
  assert.ok(result!.draft !== null);
  const draftDate = new Date(result!.draft!.dueAt!);
  const expected = new Date(2026, 10, 13);
  assert.equal(draftDate.getDate(), expected.getDate());
  assert.equal(draftDate.getMonth(), expected.getMonth());
});

test('"in 1 week" produces a draft with date 7 days out and asks for time', () => {
  const result = handleAssistantMessage('Need to pay rent in 1 week', null, [], {}, now);
  assert.ok(result !== null);
  assert.equal(result!.response.type, 'clarification');
  assert.ok(result!.draft !== null);
  const draftDate = new Date(result!.draft!.dueAt!);
  const expected = new Date(2026, 10, 18);
  assert.equal(draftDate.getDate(), expected.getDate());
  assert.equal(draftDate.getMonth(), expected.getMonth());
});

test('"in 2 weeks" sets a date 14 days out and asks for time', () => {
  const result = resolveTaskDraft('Remind me to call dentist in 2 weeks', null, now);
  assert.ok(result !== null);
  assert.equal(result!.response.type, 'clarification');
  assert.ok(result!.draft !== null);
  const draftDate = new Date(result!.draft!.dueAt!);
  const expected = new Date(2026, 10, 25);
  assert.equal(draftDate.getDate(), expected.getDate());
  assert.equal(draftDate.getMonth(), expected.getMonth());
});

test('"in 3 months" sets a date 3 months out and asks for time', () => {
  const result = resolveTaskDraft('Need to renew passport in 3 months', null, now);
  assert.ok(result !== null);
  assert.equal(result!.response.type, 'clarification');
  assert.ok(result!.draft !== null);
  const draftDate = new Date(result!.draft!.dueAt!);
  const expected = new Date(2027, 1, 11);
  assert.equal(draftDate.getMonth(), expected.getMonth());
  assert.equal(draftDate.getFullYear(), expected.getFullYear());
});

test('"in N days" then time produces a valid proposal', () => {
  const first = resolveTaskDraft('Remind me to submit report in 2 days', null, now);
  assert.ok(first !== null);
  assert.equal(first!.response.type, 'clarification');
  const second = resolveTaskDraft('at 3pm', first!.draft, now);
  assert.ok(second !== null);
  assert.equal(second!.response.type, 'proposal');
  if (second!.response.type === 'proposal' && second!.response.action.type === 'create_task') {
    assert.equal(new Date(second!.response.action.task.dueAt!).getHours(), 15);
    assert.equal(new Date(second!.response.action.task.dueAt!).getDate(), 13);
  }
});

// -------- Unsupported recurrence patterns --------

test('"every 2 weeks" and "fortnight" are rejected with a clear message', () => {
  const result1 = handleAssistantMessage('Remind me to exercise every 2 weeks at 8 AM', null, [], {}, now);
  assert.equal(result1?.response.type, 'clarification');
  assert.ok(result1!.response.message.includes('not supported'));
  const result2 = handleAssistantMessage('Go to market fortnight at 9am', null, [], {}, now);
  assert.equal(result2?.response.type, 'clarification');
  assert.ok(result2!.response.message.includes('not supported'));
});

test('"biweekly" is rejected as ambiguous', () => {
  const result = handleAssistantMessage('Remind me for biweekly team meeting', null, [], {}, now);
  assert.equal(result?.response.type, 'clarification');
  assert.ok(result!.response.message.includes('ambiguous') || result!.response.message.includes('Biweekly'));
});

test('"every other day" is rejected with a clear message', () => {
  const result = handleAssistantMessage('Remind me to take medication every other day at 8 AM', null, [], {}, now);
  assert.equal(result?.response.type, 'clarification');
  assert.ok(result!.response.message.includes('not supported'));
});

test('"every 3 days" is rejected (custom interval not supported)', () => {
  const result = handleAssistantMessage('Remind me to water plants every 3 days', null, [], {}, now);
  assert.equal(result?.response.type, 'clarification');
  assert.ok(result!.response.message.includes('not supported'));
});

test('"every 3 weeks" is rejected (custom interval not supported)', () => {
  const result = handleAssistantMessage('Remind me for dentist every 3 weeks', null, [], {}, now);
  assert.equal(result?.response.type, 'clarification');
  assert.ok(result!.response.message.includes('not supported'));
});

test('"in 2 weeks" (one-time) is distinct from "every 2 weeks" (rejected recurrence)', () => {
  const oneTime = resolveTaskDraft('Remind me to review plan in 2 weeks', null, now);
  assert.ok(oneTime !== null);
  assert.equal(oneTime!.response.type, 'clarification');
  assert.ok(!oneTime!.response.message.includes('not supported'), 'One-time future date must not say "not supported"');
  assert.ok(oneTime!.draft?.dueAt !== null, 'Draft must have a due date set');
  const recurring = resolveTaskDraft('Remind me to exercise every 2 weeks at 8 AM', null, now);
  assert.ok(recurring !== null);
  assert.equal(recurring!.response.type, 'clarification');
  assert.ok(recurring!.response.message.includes('not supported'));
});

// -------- Name ambiguity detection --------

test('extractCandidateNames filters common words and returns proper nouns', () => {
  const names = extractCandidateNames('Call John about the meeting');
  assert.ok(names.includes('john'));
  assert.ok(!names.includes('call'));
  assert.ok(!names.includes('meeting'));
});

test('extractCandidateNames returns unique names only', () => {
  const names = extractCandidateNames('Call John, then meet John at noon');
  assert.equal(names.filter(n => n === 'john').length, 1);
});

test('no ambiguity when fewer than two tasks match the name', () => {
  const tasks = [makeTask('1', 'Call John', null)];
  assert.equal(detectNameAmbiguity('Call John', tasks), null);
});

test('detects ambiguity when two tasks share a contact name', () => {
  const tasks = [
    makeTask('1', 'Call John about insurance', null),
    makeTask('2', 'Meeting with John from bank', null),
  ];
  const result = detectNameAmbiguity('Call John', tasks);
  assert.ok(result !== null);
  assert.equal(result!.name, 'john');
  assert.equal(result!.tasks.length, 2);
});

test('completed tasks are excluded from ambiguity detection', () => {
  const tasks = [
    makeTask('1', 'Call John about insurance', null),
    { ...makeTask('2', 'Meeting with John from bank', null), status: 'completed' as const },
  ];
  assert.equal(detectNameAmbiguity('Call John', tasks), null);
});

test('formatNameAmbiguityMessage includes task titles and an action prompt', () => {
  const tasks = [
    makeTask('1', 'Call John about insurance', new Date(2026, 10, 12).toISOString()),
    makeTask('2', 'Meeting with John from bank', new Date(2026, 10, 18).toISOString()),
  ];
  const ambiguity = detectNameAmbiguity('Call John', tasks)!;
  const message = formatNameAmbiguityMessage(ambiguity, 'Call John');
  assert.ok(message.includes('Call John about insurance'));
  assert.ok(message.includes('Meeting with John from bank'));
  assert.ok(message.includes('Call John'));
});

// -------- Clarification workflow with name ambiguity --------

test('short phrase with matching name in multiple tasks emits enriched clarification', () => {
  const tasks = [
    makeTask('1', 'Call John about insurance', null),
    makeTask('2', 'Meeting with John from bank', null),
  ];
  const result = handleAssistantMessage('Call John', null, tasks, {}, now);
  assert.ok(result !== null);
  assert.equal(result!.response.type, 'clarification');
  assert.ok(result!.response.message.toLowerCase().includes('john'), 'Clarification must mention the matching name');
  assert.ok(result!.draft !== null, 'Draft must exist so the user can proceed with timing');
  assert.equal(result!.draft!.title, 'Call John');
});

test('short phrase with no matching tasks uses standard "when?" clarification', () => {
  const result = handleAssistantMessage('PF transfer', null, [], {}, now);
  assert.equal(result?.response.type, 'clarification');
  assert.ok(result!.response.message.includes('When should I remind'));
});

test('after name ambiguity clarification, user can provide timing to create a new task', () => {
  const tasks = [
    makeTask('1', 'Call John about insurance', null),
    makeTask('2', 'Meeting with John from bank', null),
  ];
  const first = handleAssistantMessage('Call John', null, tasks, {}, now)!;
  assert.equal(first.response.type, 'clarification');
  const second = handleAssistantMessage('tomorrow at 2pm', first.draft, tasks, {}, now)!;
  assert.equal(second.response.type, 'proposal');
  if (second.response.type === 'proposal' && second.response.action.type === 'create_task') {
    assert.equal(second.response.action.task.title, 'Call John');
    assert.equal(proposalDueHour(second), 14);
  }
});

test('single-match name does not trigger ambiguity and uses standard clarification', () => {
  const tasks = [makeTask('1', 'Call John about insurance', null)];
  const result = handleAssistantMessage('Call John', null, tasks, {}, now)!;
  assert.equal(result.response.type, 'clarification');
  assert.ok(result.response.message.includes('When should I remind'));
});

// -------- Regression guard: "in X minutes/hours" unchanged --------

test('"in 30 minutes" still resolves as exact time (unchanged behaviour)', () => {
  const result = handleAssistantMessage('Remind me to drink water in 30 minutes', null, [], {}, now);
  assert.ok(result !== null);
  const dueDate = proposalDueDate(result!);
  assert.equal(dueDate.getHours(), 10);
  assert.equal(dueDate.getMinutes(), 30);
});

test('"in 1 hour" still resolves as exact time (unchanged behaviour)', () => {
  const result = handleAssistantMessage('Remind me to call doctor in 1 hour', null, [], {}, now);
  assert.ok(result !== null);
  const dueDate = proposalDueDate(result!);
  assert.equal(dueDate.getHours(), 11);
  assert.equal(dueDate.getMinutes(), 0);
});
