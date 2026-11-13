export function createSerialQueue(timeoutMs = 5000) {
  let tail: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(operation: () => Promise<T>, after?: () => Promise<void>): Promise<T | undefined> {
    const work = tail.catch(() => undefined).then(operation);
    const queued = after ? work.then(after) : work;
    tail = queued.catch(() => undefined);
    return settleNativeNotification<T | undefined>(work, undefined, timeoutMs);
  };
}

export const NATIVE_NOTIFICATION_TIMEOUT_MS = 5000;

export function settleNativeNotification<T>(operation: Promise<T>, fallback: T, timeoutMs = NATIVE_NOTIFICATION_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve) => {
    let timeout: ReturnType<typeof setTimeout>;
    const settle = (value: T) => { clearTimeout(timeout); resolve(value); };
    timeout = setTimeout(() => resolve(fallback), timeoutMs);
    operation.then(settle, () => settle(fallback));
  });
}
