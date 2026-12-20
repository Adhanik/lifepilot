import { test } from "node:test";
import assert from "node:assert/strict";
import { permissionForReminderSave } from "./notification-permission";
for (const [granted, canAskAgain, expectedRequests] of [
  [true, true, 0],
  [false, false, 0],
  [false, true, 1],
] as const)
  test(`permission gate ${granted}/${canAskAgain}`, async () => {
    let requests = 0;
    const result = await permissionForReminderSave(
      async () => ({ granted, canAskAgain }),
      async () => {
        requests++;
        return { granted: true, canAskAgain: true };
      },
    );
    assert.equal(requests, expectedRequests);
    assert.equal(result, granted || canAskAgain);
  });
test("denial remains an unscheduled save and never retries the dialog", async () => {
  let requests = 0;
  assert.equal(
    await permissionForReminderSave(
      async () => ({ granted: false, canAskAgain: true }),
      async () => {
        requests++;
        return { granted: false, canAskAgain: false };
      },
    ),
    false,
  );
  assert.equal(requests, 1);
});
