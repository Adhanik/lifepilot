export function dateLabel(value: string, now = new Date()): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  );
  return sameDay(date, now)
    ? "Today"
    : sameDay(date, tomorrow)
      ? "Tomorrow"
      : date.toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          ...(date.getFullYear() !== now.getFullYear()
            ? { year: "numeric" as const }
            : {}),
        });
}
export function readableSchedule(
  value: string,
  hasTime = true,
  now = new Date(),
): string {
  const label = dateLabel(value, now);
  if (label === "Date unavailable") return label;
  return `${label} · ${hasTime ? new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Any time"}`;
}
