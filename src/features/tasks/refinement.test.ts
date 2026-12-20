import { test } from "node:test";
import assert from "node:assert/strict";
import { groupTasks } from "./task-utils";
import { dateLabel, readableSchedule } from "./date-label";
import { quickReminderInput } from "./quick-reminder";
import type { Task } from "./task-model";
test("completed history sorts by completion time, not due date or later edits", () => {
  const old = {
    id: "old",
    status: "completed",
    dueAt: "2027-01-01T10:00:00Z",
    completedAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-05T10:00:00Z",
  } as Task;
  const recent = {
    ...old,
    id: "recent",
    dueAt: null,
    completedAt: "2026-12-03T10:00:00Z",
  };
  const tasks = [old, recent];
  assert.deepEqual(
    groupTasks(tasks).completed.map((t) => t.id),
    ["recent", "old"],
  );
  assert.equal(tasks[0], old);
});
test("relative display labels respect local calendar and year boundaries", () => {
  const now = new Date(2026, 11, 31, 23, 45);
  assert.equal(
    dateLabel(new Date(2026, 11, 31, 1).toISOString(), now),
    "Today",
  );
  assert.equal(
    dateLabel(new Date(2027, 0, 1, 22).toISOString(), now),
    "Tomorrow",
  );
  assert.match(dateLabel(new Date(2027, 0, 2).toISOString(), now), /2027/);
  assert.equal(dateLabel("invalid", now), "Date unavailable");
  assert.equal(
    readableSchedule(now.toISOString(), false, now),
    "Today · Any time",
  );
});
test("inline Inbox capture remains unscheduled and can schedule the same task without losing metadata", () => {
  const input = quickReminderInput(
    "  Review notes  ",
    null,
    false,
    false,
    "once",
    true,
  );
  assert.equal(input.task.title, "Review notes");
  assert.equal(input.task.dueAt, null);
  assert.equal(input.reminder, null);
  const original = {
    ...input.task,
    id: "inbox-existing",
    revision: 2,
    description: "Keep this",
    category: "Work",
    priority: "high",
  } as Task;
  const scheduled = quickReminderInput(
    original.title,
    new Date(2026, 11, 4, 17),
    true,
    true,
    "once",
    false,
    new Date(2026, 11, 3),
    original,
  );
  assert.equal(scheduled.task.description, original.description);
  assert.equal(scheduled.task.category, "Work");
  assert.equal(scheduled.task.priority, "high");
  assert.equal(scheduled.reminder?.offset, "due");
});
