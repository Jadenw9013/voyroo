"use client";

import { useState } from "react";
import { useClock } from "@/client/hooks";
import { useTrip } from "@/client/store";
import { dueLabel, nextTask, taskStatus } from "@/domain/readiness";
import { formatDay, isZone, wallTimeIssue } from "@/domain/time";
import type { Todo, When } from "@/domain/types";
import { Icon } from "@/ui/Icon";
import { Sheet } from "@/ui/Sheet";
import { btn, field, label } from "@/ui/kit";
import { ClockCheck, ZoneField } from "../item/LocalClock";
import { PeoplePicker } from "./Packing";

/** Link to the actual prerequisite, even when it is waiting on a different trip member. */
export function NextTask() {
  const { trip, syncedAt } = useTrip();
  const now = useClock(syncedAt);
  const [selected, setSelected] = useState<Todo | null>(null);
  const task = nextTask(trip, now);
  if (!task && !selected) return null;
  return <>
    {task && <button type="button" aria-haspopup="dialog" className="flex w-full min-w-0 items-center gap-3 border-y border-line py-4 text-left hover:bg-sunken" onClick={() => setSelected(task)}>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="block font-semibold text-accent">Before you go</span>
        <span className="block text-xl leading-snug font-bold">{task.text}</span>
        {task.nextAction && <span className="mt-1 block">{task.nextAction}</span>}
        <span className="mt-1 block text-base text-muted">{[task.who ?? "Unassigned", dueLabel(task, trip.tz)].filter(Boolean).join(" · ")}</span>
      </span>
      <Icon name="chevronRight" className="size-5 shrink-0" />
    </button>}
    {selected && <EditTodo todo={selected} onClose={() => setSelected(null)} />}
  </>;
}

/** Diff against the snapshot at open. Untouched fields survive edits from a second device. */
export function EditTodo({ todo, onClose }: { todo: Todo; onClose: () => void }) {
  const { apply, trip, syncedAt } = useTrip();
  const now = useClock(syncedAt);
  const [original] = useState(todo);
  const [task, setTask] = useState(todo);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [zone, setZone] = useState(todo.due?.tz ?? trip.tz);
  const [time, setTime] = useState(todo.due?.time ?? "");
  const [fold, setFold] = useState(todo.due?.fold);
  const due = task.due ? { date: task.due.date, tz: zone, ...(time && { time }), ...(time && fold && { fold }) } : null;
  const others = trip.todos.filter((t) => t.id !== task.id);
  const missing = task.dependsOn?.filter((id) => !others.some((t) => t.id === id)) ?? [];
  const status = taskStatus(task, trip, now);
  const update = (patch: Partial<Todo>) => setTask({ ...task, ...patch });
  function toggle(id: string, enabled: boolean) {
    const dependsOn = enabled ? [...(task.dependsOn ?? []), id] : task.dependsOn?.filter((v) => v !== id);
    update({ dependsOn: dependsOn?.length ? dependsOn : undefined });
  }

  async function submit() {
    if (busy) return;
    if (!task.text.trim()) return setError("Say what needs doing.");
    if (due && !isZone(zone)) return setError("Choose a valid time zone.");
    const issue = wallTimeIssue(due, trip.tz);
    if (issue) return setError(issue);
    const changed: Record<string, unknown> = {};
    const trimmed = (value?: string) => value?.trim() || undefined;
    const edits: Partial<Todo> = { ...task, text: task.text.trim(), note: trimmed(task.note), nextAction: trimmed(task.nextAction), source: trimmed(task.source), due: due ?? undefined };
    for (const key of ["text", "who", "itemId", "note", "dependsOn", "due", "nextAction", "checkedOn", "source", "done"] as const) {
      if (JSON.stringify(original[key]) !== JSON.stringify(edits[key])) changed[key] = edits[key] ?? null;
    }
    if (!Object.keys(changed).length) return onClose();
    setBusy(true);
    const r = await apply([{ op: "todo.update", id: todo.id, set: changed }]);
    if (r.ok) onClose();
    else { setBusy(false); setError(r.error); }
  }
  return (
    <Sheet open onClose={onClose} title="Edit to-do">
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex min-w-0 flex-col gap-4 pt-1">
        <label className={label}>
          What needs doing
          <textarea data-autofocus value={task.text} onChange={(e) => update({ text: e.target.value })} maxLength={300} rows={2} className={field} />
        </label>
        {status.reasons.length > 0 && <div className="border-l-2 border-todo pl-3 font-semibold wrap-anywhere text-todo">
          {status.reasons.map((reason, i) => <p key={i}>{reason}</p>)}
        </div>}
        <label className={label}>Next action
          <input className={field} value={task.nextAction ?? ""} onChange={(e) => update({ nextAction: e.target.value })} maxLength={300} />
        </label>
        <PeoplePicker legend="Who's on it" value={task.who ?? null} onChange={(who) => update({ who: who ?? undefined })} none="Nobody yet" />
        <label className={label}>Local due date
          <input type="date" className={field} value={task.due?.date ?? ""} onChange={(e) => { update({ due: e.target.value ? { date: e.target.value } : undefined }); setFold(undefined); }} />
        </label>
        {due && <>
          <label className={label}>Local deadline (optional)
            <input type="time" className={field} value={time} onChange={(e) => { setTime(e.target.value); setFold(undefined); }} />
          </label>
          <ZoneField title="Deadline time zone" common={[trip.tz, trip.homeTz]} value={zone} change={(value) => { setZone(value); setFold(undefined); }} />
          <ClockCheck title="Deadline" when={due as When} tz={trip.tz} onPick={setFold} />
        </>}
        <label className={label}>Linked stop
          <select className={field} value={task.itemId ?? ""} onChange={(e) => update({ itemId: e.target.value || undefined })}>
            <option value="">No linked stop</option>
            {task.itemId && !trip.items.some((i) => i.id === task.itemId) && <option value={task.itemId}>Removed stop</option>}
            {trip.items.map((i) => <option key={i.id} value={i.id}>{i.start && `${formatDay(i.start.date)} · `}{i.title}{i.stage === "cancelled" && " (canceled)"}</option>)}
          </select>
        </label>
        {(others.length > 0 || missing.length > 0) && <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent">Depends on ({task.dependsOn?.length ?? 0})</summary>
          {missing.map((id) => <button key={id} type="button" className={btn.secondary} onClick={() => toggle(id, false)}>Clear missing prerequisite</button>)}
          {others.map((t) => <label key={t.id} className="flex min-h-11 items-center gap-3 py-1 wrap-anywhere">
            <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={!!task.dependsOn?.includes(t.id)} onChange={(e) => toggle(t.id, e.target.checked)} />
            {t.text}{t.done && " (done)"}
          </label>)}
        </details>}
        <label className={label}>Source
          <input className={field} value={task.source ?? ""} onChange={(e) => update({ source: e.target.value })} maxLength={300} />
        </label>
        <label className={label}>Last checked
          <input className={field} type="date" value={task.checkedOn ?? ""} onChange={(e) => update({ checkedOn: e.target.value || undefined })} />
        </label>
        <label className={label}>Note
          <textarea value={task.note ?? ""} onChange={(e) => update({ note: e.target.value })} maxLength={300} rows={2} className={field} />
        </label>
        <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" className="size-5 accent-accent" checked={task.done} onChange={(event) => update({ done: event.target.checked })} />Task completed</label>
        {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
        <button type="submit" disabled={busy} className={btn.primary}><Icon name="check" />Save</button>
      </form>
    </Sheet>
  );
}
