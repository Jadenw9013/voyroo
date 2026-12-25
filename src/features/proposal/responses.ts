import { formatMinor } from "@/domain/money";
import type { Proposal } from "@/domain/pitch";
import type { OwnerView, ProposalReply } from "@/domain/proposal";
import { formatDay, formatTime } from "@/domain/time";

export function responseCounts({ replies, roster }: Pick<OwnerView, "replies" | "roster">) {
  const live = replies.filter(r => !r.withdrawn);
  const matched = new Set(live.map(r => r.rosterId));
  const count = (status: string) => live.filter(r => r.answer.status === status).length;
  return {
    invited: roster.length, replied: live.length, in: count("in"), maybe: count("maybe"), out: count("out"),
    waiting: roster.length ? roster.filter(r => !matched.has(r.id)).length : null,
    reconfirm: live.filter(r => r.needsReview).length,
    confirmed: live.filter(r => r.confirmed && r.answer.status === "in" && !r.needsReview).length,
  };
}

/** A general yes on an older form never opts anyone in to a specific activity. */
export function activityCounts(replies: ProposalReply[]) {
  const counts = new Map<string, { Yes: number; Maybe: number; No: number }>();
  for (const reply of replies) {
    if (reply.withdrawn || reply.needsReview || reply.answer.status === "out") continue;
    for (const [id, answer] of Object.entries(reply.answer.activities ?? {})) {
      const current = counts.get(id) ?? { Yes: 0, Maybe: 0, No: 0 };
      current[answer]++;
      counts.set(id, current);
    }
  }
  return counts;
}

export const filters = {
  all: "All responses", question: "Open questions", review: "Needs review", maybe: "Undecided",
  pto: "Dates & time off", budget: "Budget", sharing: "Room sharing", training: "Training", shoot: "Optional activities",
  unmatched: "Unmatched", confirmed: "Confirmed travelers", withdrawn: "Withdrawn",
};
export type ResponseFilter = keyof typeof filters;
export function matchesFilter(r: ProposalReply, filter: ResponseFilter) {
  if (filter === "all") return true;
  if (filter === "review") return r.needsReview || r.confirmationReview;
  if (filter === "withdrawn") return r.withdrawn;
  if (r.withdrawn) return false;
  if (filter === "shoot") return !!r.answer.shoot || !!Object.keys(r.answer.activities ?? {}).length;
  if (filter === "question") return !!r.answer.note && !r.resolved;
  if (filter === "maybe") return r.answer.status === "maybe";
  if (filter === "unmatched") return !r.rosterId;
  if (filter === "confirmed") return r.confirmed;
  return !!r.answer[filter];
}

export function invitationText(title: string, url: string, review: boolean) {
  const ask = review ? "Plans have changed. Could you check the details and confirm your answer?" : "Could you let me know if you can join?";
  return `${title} — ${ask}\nPlease open the link on the same device you used before.\n${url}`;
}

export function contextDescription(p: Proposal, r: ProposalReply) {
  const context = r.answer.context;
  if (!context) return null;
  const missing = `${r.contextLabel || "Original topic"} · No longer in the published plan`;
  if (context.kind === "day") {
    if (context.id < p.startDate || context.id > p.endDate) return missing;
    return [formatDay(context.id), ...p.stops.filter(s => s.date === context.id).map(s => s.title)].join(" · ");
  }
  if (context.kind === "item") {
    const s = p.stops.find(s => s.id === context.id);
    if (!s) return missing;
    return [s.title, s.date && formatDay(s.date), s.time && formatTime(s.time)].filter(Boolean).join(" · ");
  }
  const line = p.budget?.flatMap(b => b.lines).find(l => l.id === context.id);
  if (!line) return missing;
  const price = line.low === undefined ? "" : formatMinor(line.low, line.currency);
  const high = line.high === undefined || line.high === line.low ? "" : "–" + formatMinor(line.high, line.currency);
  return [line.title, price + high].filter(Boolean).join(" · ");
}

/** No reply prose, names or free-form labels are used to seed a shared task. */
export function taskSuggestion(r: ProposalReply) {
  switch (r.answer.context?.kind) {
    case "day": return `Check the schedule for ${formatDay(r.answer.context.id)}`;
    case "cost": return "Verify the estimate and update the trip budget";
    case "item": return "Check the activity details before booking";
    default: return "Review the plan before booking";
  }
}
export function safeTask(text: string, r: ProposalReply) {
  const clean = (s: string) => s.trim().normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
  const value = clean(text);
  const contains = (s: string) => (" " + value.replace(/[^\p{L}\p{N}]+/gu, " ") + " ").includes(" " + clean(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ");
  return !!value && value.length <= 300 && !/@|https?:|www\.|\d{5}|\b(?:passcode|password|door code)\b/.test(value)
    && !contains(r.answer.name) && !(r.answer.note && contains(r.answer.note));
}
