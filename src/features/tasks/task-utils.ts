import { Task, TaskInput } from "./task-model";

export function reminderRequiresReschedule(
  previous: Task,
  next: TaskInput,
  reminder?: {
    offset: string;
    customAt: string | null;
    recurrence: string;
    weekdays: number[];
  } | null,
  input?: {
    offset: string;
    customAt: string | null;
    recurrence: string;
    weekdays: number[];
  } | null,
): boolean {
  if (!reminder || !input) return false;
  const scheduleChanged =
    reminder.offset !== input.offset ||
    reminder.customAt !== input.customAt ||
    reminder.recurrence !== input.recurrence ||
    JSON.stringify(reminder.weekdays) !== JSON.stringify(input.weekdays);
  return (
    scheduleChanged ||
    (reminder.offset !== "custom" &&
      (previous.dueAt !== next.dueAt ||
        previous.dueHasTime !== next.dueHasTime))
  );
}

export function editingDueAt(
  task: Task,
  reminder?: { recurrence: string; nextAt: string | null },
): string | null {
  return reminder && reminder.recurrence !== "once" && reminder.nextAt
    ? reminder.nextAt
    : task.dueAt;
}

export function prepareTaskInput(input: TaskInput): TaskInput {
  const title = input.title.trim();
  if (!title) throw new Error("Give your task a title.");
  if (title.length > 200)
    throw new Error("Keep the title to 200 characters or fewer.");
  const description = input.description?.trim() || null;
  if (description && description.length > 4000)
    throw new Error("Keep the description to 4,000 characters or fewer.");
  if (input.dueAt && Number.isNaN(Date.parse(input.dueAt)))
    throw new Error("Choose a valid due date.");
  return { ...input, title, description };
}

export function isOverdue(task: Task, now = new Date()): boolean {
  return (
    task.status !== "completed" &&
    task.dueAt !== null &&
    new Date(task.dueAt).getTime() < startOfToday(now).getTime()
  );
}

export function isDueToday(task: Task, now = new Date()): boolean {
  if (!task.dueAt) return false;
  const date = new Date(task.dueAt);
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  );
  return date >= startOfToday(now) && date < tomorrow;
}

export function formatDueDate(task: Task): string {
  if (!task.dueAt) return "No deadline";
  const date = new Date(task.dueAt);
  const label = date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear()
      ? { year: "numeric" as const }
      : {}),
  });
  return `${label} · ${task.dueHasTime ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Any time"}`;
}

export function groupTasks(
  tasks: Task[],
  reminders: Record<string, { recurrence: string; nextAt: string | null }> = {},
  now = new Date(),
): {
  overdue: Task[];
  today: Task[];
  upcoming: Task[];
  unscheduled: Task[];
  completed: Task[];
} {
  const groups = {
    overdue: [] as Task[],
    today: [] as Task[],
    upcoming: [] as Task[],
    unscheduled: [] as Task[],
    completed: [] as Task[],
  };
  tasks.forEach((task) => {
    if (task.status === "completed") groups.completed.push(task);
    else {
      const reminder = reminders[task.id];
      const display =
        reminder?.recurrence !== "once" && reminder?.nextAt
          ? { ...task, dueAt: reminder.nextAt }
          : task;
      if (isOverdue(display, now)) groups.overdue.push(display);
      else if (isDueToday(display, now)) groups.today.push(display);
      else if (display.dueAt) groups.upcoming.push(display);
      else groups.unscheduled.push(display);
    }
  });
  for (const key of ["overdue", "today", "upcoming"] as const)
    groups[key].sort(
      (a, b) =>
        Date.parse(a.dueAt!) - Date.parse(b.dueAt!) || a.id.localeCompare(b.id),
    );
  groups.completed.sort(
    (a, b) =>
      Date.parse(b.completedAt ?? b.updatedAt) -
        Date.parse(a.completedAt ?? a.updatedAt) || a.id.localeCompare(b.id),
  );
  return groups;
}

function startOfToday(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
