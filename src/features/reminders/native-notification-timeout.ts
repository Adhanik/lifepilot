export function createSerialQueue(timeoutMs = 5000) {
  let tail: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(operation: () => Promise<T>, after?: () => Promise<void>): Promise<T | undefined> {
    let execute!: () => Promise<T>;
    const work = new Promise<T>((resolve, reject) => {
      execute = () => { operation().then(resolve, reject); return work; };
    });
    const queued = tail.catch(() => undefined).then(async () => {
      const result = await execute();
      if (after) await after();
      return result;
    });
    tail = queued.catch(() => undefined);
    void queued.catch(() => undefined);
    return settleNativeNotification<T | undefined>(queued, undefined, timeoutMs);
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
