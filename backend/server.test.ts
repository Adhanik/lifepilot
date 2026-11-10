import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modelMessages, systemPrompt, parseProviderContent } from './prompt';

test('model prompt supplies local time and only selected task context', () => {
  const messages = modelMessages({ message: 'What is due?', now: '2026-06-01T10:00:00Z', timezone: 'America/New_York', tasks: [{ id: 'task-1', title: 'Pay bill' }], history: [] });
  assert.equal(messages.at(-1)?.content, 'What is due?');
  assert.ok(messages[1].content.includes('task-1'));
  assert.ok(messages[1].content.includes('America/New_York'));
});
test('system prompt prohibits direct mutations and ambiguous matching', () => {
  assert.ok(systemPrompt().includes('Never execute actions'));
  assert.ok(systemPrompt().includes('request clarification'));
});


test('plain provider text is safe only as a conversational answer', () => {
  assert.deepEqual(parseProviderContent('Hello!'), { type: 'answer', message: 'Hello!' });
});
test('malformed structured action content is rejected', () => {
  assert.throws(() => parseProviderContent('{"type":"proposal","action":{"type":"execute_sql"}}'));
});
