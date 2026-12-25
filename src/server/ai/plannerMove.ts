import { createHash } from "node:crypto";
import { createUIMessageStream, createUIMessageStreamResponse, type UIMessage } from "ai";
import { focusedMove } from "@/domain/plannerMove";
import { touchesBooked } from "@/domain/ops";
import type { Trip } from "@/domain/types";
import type { TripStore } from "../store";
import type { ChangeResult } from "./tools";

export async function moveResponse(last: UIMessage, trip: Trip, store: TripStore, me: string) {
  if (last.role !== "user" || last.parts.length !== 1 || last.parts[0].type !== "text") return null;
  const text = last.parts[0].text;
  const move = focusedMove(text, trip);
  if (!move) return null;
  let result: ChangeResult;
  const key = createHash("sha256").update(JSON.stringify([trip.id, me, last.id, text])).digest("hex");
  if (!move.op) result = { ok: false, error: move.error };
  else {
    const op = move.op;
    const { start, end } = op.set;
    const summary = [move.item.title + " · " + start.date + " · " + start.time + (end?.time ? "–" + end.time : "")];
    if (touchesBooked(trip, op)) {
      result = { ok: false, needsConfirmation: true, ops: [op], summary, message: "This activity is booked. Confirm the new times before changing it." };
    } else {
      const saved = await store.apply(trip.id, [op], { author: me + " via assistant", key });
      result = saved.ok ? { ok: true, entryId: saved.entry.id, summary: saved.replayed ? saved.entry.summary : summary, itemIds: [op.id] } : { ok: false, error: "That time could not be changed. Refresh the itinerary and try again." };
    }
  }
  return createUIMessageStreamResponse({ stream: createUIMessageStream({ execute({ writer }) {
    writer.write({ type: "start" });
    writer.write({ type: "tool-input-available", toolCallId: key, toolName: "update_items", input: { updates: move.op ? [{ id: move.op.id, time: move.op.set.start.time, endTime: move.op.set.end?.time }] : [] } });
    writer.write({ type: "tool-output-available", toolCallId: key, output: result });
    writer.write({ type: "finish" });
  } }) });
}
