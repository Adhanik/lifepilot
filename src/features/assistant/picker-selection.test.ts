import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPickerSelection } from './picker-selection';

test('Cancel preserves the previous picker selection', () => {
  const previous = new Date(2026, 10, 12, 14);
  assert.equal(applyPickerSelection(previous, new Date(2027, 0, 1, 9), false), previous);
});

test('Done applies the newly selected picker value without mutating it', () => {
  const candidate = new Date(2027, 0, 1, 9);
  const result = applyPickerSelection(new Date(2026, 10, 12, 14), candidate, true)!;
  assert.equal(result.getTime(), candidate.getTime());
  assert.notEqual(result, candidate);
});
