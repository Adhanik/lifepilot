import { prepareTaskInput } from "./task-utils";
import type { Task, TaskInput } from "./task-model";
import type { ReminderInput } from "../reminders/reminder-model";
export function quickReminderInput(
  title: string,
  date: Date | null,
  hasTime: boolean,
  notify: boolean,
  recurrence: ReminderInput["recurrence"],
  unscheduled: boolean,
  now = new Date(),
  original?: Task,
  followupMode?: ReminderInput["followupMode"],
): { task: TaskInput; reminder: ReminderInput | null } {
  if (!unscheduled && (!date || !hasTime || !Number.isFinite(date.getTime())))
    throw new Error("Choose a date and time first.");
  if (!unscheduled && date!.getTime() <= now.getTime())
    throw new Error("Choose a time in the future.");
  if (!notify && recurrence !== "once" && !unscheduled)
    throw new Error("Repeating reminders need notifications enabled.");
  const task = prepareTaskInput({
    title,
    description: original?.description ?? null,
    category: original?.category ?? null,
    priority: original?.priority ?? "none",
    status: original?.status ?? "active",
    dueAt: unscheduled ? null : date!.toISOString(),
    dueHasTime: !unscheduled,
  });
  return {
    task,
    reminder:
      !unscheduled && notify
        ? { offset: "due", customAt: null, recurrence, weekdays: [], ...(followupMode ? { followupMode } : {}) }
        : null,
  };
}
export class SubmissionGate {
  private busy = false;
  private done = false;
  claim() {
    if (this.busy || this.done) return false;
    this.busy = true;
    return true;
  }
  release() {
    this.busy = false;
  }
  complete() {
    this.done = true;
    this.busy = false;
  }
}
