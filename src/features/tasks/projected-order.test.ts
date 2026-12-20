import { test } from "node:test";
import assert from "node:assert/strict";
import { groupTasks } from "./task-utils";
import type { Task } from "./task-model";
test("upcoming sorts by projected recurrence, not the historical anchor", () => {
  const a = {
    id: "a",
    status: "active",
    dueAt: "2026-01-01T10:00:00Z",
  } as Task;
  const b = {
    id: "b",
    status: "active",
    dueAt: "2026-12-02T10:00:00Z",
  } as Task;
  assert.deepEqual(
    groupTasks(
      [a, b],
      { a: { recurrence: "daily", nextAt: "2026-12-03T10:00:00Z" } },
      new Date("2026-11-30T00:00:00Z"),
    ).upcoming.map((t) => t.id),
    ["b", "a"],
  );
  assert.equal(a.dueAt, "2026-01-01T10:00:00Z");
});
