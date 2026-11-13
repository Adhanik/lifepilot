import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DraftOperations } from './draft-operation';

test('repeated taps claim exactly one operation', () => {
  const operations = new DraftOperations();
  assert.equal(operations.claim(7), true);
  assert.equal(operations.claim(7), false);
  assert.equal(operations.has(7), true);
});

test('failed operations release loading so the same draft can retry', () => {
  const operations = new DraftOperations();
  assert.equal(operations.claim(7), true);
  operations.release(7);
  assert.equal(operations.has(7), false);
  assert.equal(operations.claim(7), true);
});
