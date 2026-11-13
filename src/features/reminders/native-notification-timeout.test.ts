import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSerialQueue, settleNativeNotification } from './native-notification-timeout';

test('native notification success and failure preserve their outcomes', async () => {
  assert.equal(await settleNativeNotification(Promise.resolve(true), false, 50), true);
  assert.equal(await settleNativeNotification(Promise.reject(new Error('unavailable')), false, 50), false);
});

test('a native notification that never settles does not block task persistence', async () => {
  const never = new Promise<boolean>(() => undefined);
  assert.equal(await settleNativeNotification(never, false, 20), false);
  assert.equal(await settleNativeNotification(Promise.resolve(true), false, 50), true);
});
test('caller timeout never overlaps native work or its late-completion cleanup', async () => {
  const queue = createSerialQueue(5);
  const events: string[] = [];
  let finish!: () => void;
  const delayed = new Promise<void>((resolve) => { finish = resolve; });
  const first = queue(async () => { events.push('schedule:start'); await delayed; events.push('schedule:late'); }, async () => { events.push('reconcile'); });
  const second = queue(async () => { events.push('next:schedule'); });
  assert.equal(await first, undefined);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(events, ['schedule:start']);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await second, undefined);
  assert.deepEqual(events, ['schedule:start', 'schedule:late', 'reconcile', 'next:schedule']);
});

test('cleanup failure does not allow overlapping native work', async () => {
  const queue = createSerialQueue(5);
  const events: string[] = [];
  let finish!: () => void;
  const delayed = new Promise<void>((resolve) => { finish = resolve; });
  await queue(async () => { events.push('schedule:start'); await delayed; events.push('schedule:late'); }, async () => { throw new Error('retry later'); });
  const next = queue(async () => { events.push('next'); });
  assert.deepEqual(events, ['schedule:start']);
  finish();
  await next;
  assert.deepEqual(events, ['schedule:start', 'schedule:late', 'next']);
});

