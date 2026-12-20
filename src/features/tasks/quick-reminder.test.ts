import { test } from "node:test";
import assert from "node:assert/strict";
import { quickReminderInput, SubmissionGate } from "./quick-reminder";
const now = new Date("2026-11-30T12:00:00Z"),
  future = new Date("2026-12-01T12:00:00Z");
test("quick reminder requires explicit time and future date", () => {
  for (const [d, h] of [
    [null, false],
    [future, false],
    [now, true],
    [new Date("bad"), true],
  ] as const)
    assert.throws(() =>
      quickReminderInput("Test", d, h, true, "once", false, now),
    );
});
test("quick reminder uses the existing task/reminder input shape", () => {
  const x = quickReminderInput(
    "  Test  ",
    future,
    true,
    true,
    "daily",
    false,
    now,
  );
  assert.equal(x.task.title, "Test");
  assert.equal(x.task.dueAt, future.toISOString());
  assert.equal(x.reminder?.recurrence, "daily");
  assert.equal(x.reminder?.offset, "due");
});
test("unscheduled capture never creates a notification or invents a date", () => {
  const x = quickReminderInput("Idea", null, false, true, "daily", true, now);
  assert.equal(x.task.dueAt, null);
  assert.equal(x.reminder, null);
});
test("notification-off scheduled tasks are explicit, recurring requires notifications", () => {
  assert.equal(
    quickReminderInput("Test", future, true, false, "once", false, now)
      .reminder,
    null,
  );
  assert.throws(() =>
    quickReminderInput("Test", future, true, false, "daily", false, now),
  );
});
test("submission gate rejects parallel calls and permanently rejects completed saves", () => {
  const gate = new SubmissionGate();
  assert.equal(gate.claim(), true);
  assert.equal(gate.claim(), false);
  gate.release();
  assert.equal(gate.claim(), true);
  gate.complete();
  gate.release();
  assert.equal(gate.claim(), false);
});
