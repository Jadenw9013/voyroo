import { addDays, formatDay, formatTime, instantOf, wallTimeIssue, zonedInstant } from "./time";
import type { Todo, Trip } from "./types";

export const taskSections = { overdue: "Overdue", soon: "Due soon", blocked: "Blocked", open: "Other tasks" };

export function dueLabel(task: Todo, tz: string): string {
  const d = task.due;
  return d ? `${formatDay(d.date)}${d.time ? ` · ${formatTime(d.time)}` : ""} · ${(d.tz ?? tz).replaceAll("_", " ")}` : "";
}

export function taskStatus(task: Todo, trip: Trip, now: number) {
  const reasons: string[] = [];
  const linked = trip.items.find((i) => task.itemId === i.id);
  if (task.itemId && !linked) reasons.push("Linked stop removed. Choose another or clear the link.");
  if (linked?.stage === "cancelled") reasons.push("Linked stop canceled. Review this task.");
  for (const id of task.dependsOn ?? []) {
    const required = trip.todos.find((t) => t.id === id);
    if (!required) reasons.push("A prerequisite was removed. Review dependencies.");
    else if (!required.done) reasons.push(`Waiting for “${required.text}”`);
  }
  const issue = wallTimeIssue(task.due, trip.tz);
  if (issue) reasons.push(issue);
  const at = !task.due || issue ? Infinity : task.due.time
    ? instantOf(task.due, trip.tz)!
    : zonedInstant(addDays(task.due.date, 1), "00:00", task.due.tz ?? trip.tz);
  const urgency = at <= now ? "overdue" : at - now <= 3 * 86400000 ? "soon" : "open";
  const section = task.done ? "done" : reasons.length ? "blocked" : urgency;
  return { section, reasons, at, urgency } as const;
}

/** Prioritize actionable prerequisites with downstream consequences. A deadline
 * only changes presentation, never a booking or the checkmark on a task. */
export function nextTask(trip: Trip, now: number) {
  const pending = trip.todos.filter((task) => !task.done);
  const impact = new Map<string, number>();
  for (const task of pending) {
    for (const dep of task.dependsOn ?? []) impact.set(dep, (impact.get(dep) ?? 0) + 1);
  }
  return pending.map((task) => {
    const { section, at } = taskStatus(task, trip, now);
    const linkedStay = trip.items.find((item) => task.itemId === item.id && item.kind === "stay" && item.booking?.state !== "booked");
    const score = (impact.get(task.id) ?? 0) * 10 + (linkedStay ? 1 : 0);
    return { task, at, score, blocked: Number(section === "blocked") };
  }).sort((a, b) => a.blocked - b.blocked || b.score - a.score || a.at - b.at)[0]?.task;
}
