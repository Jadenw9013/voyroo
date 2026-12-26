import type { Proposal } from "@/domain/pitch";
import { daysBetween, formatDay, formatTime, tripDates } from "@/domain/time";
import { each, range } from "@/domain/budget";

export function commitment(p: Proposal) {
  const days = 1 + daysBetween(p.startDate, p.endDate);
  return (
    days +
    " day" +
    (days === 1 ? "" : "s") +
    " · " +
    p.ptoDays +
    " weekday" +
    (p.ptoDays === 1 ? "" : "s") +
    " off" +
    (p.inferredPto ? " (Mon–Fri estimate)" : "")
  );
}
export function deadlineText(p: Proposal) {
  const d = p.deadline;
  return d ? "Reply by " + formatDay(d.date) + (d.time ? " at " + formatTime(d.time) : "") + " " + (d.tz || "") : "";
}
export function priceText(b: NonNullable<Proposal["budget"]>[number]) {
  return b.high > 0 ? each(b, b.basis) + " " + b.currency + " each" : "Price needed";
}
/** Only price the approved projection. A group quote needs an actual headcount. */
export function personalEstimate(p: Proposal, choices?: Record<string, string>) {
  return p.budget
    ?.map((b) => {
      let low = Math.round(b.low / b.basis),
        high = Math.round(b.high / b.basis);
      let uncertain =
        b.lines.some((l) => !l.optional && l.low === undefined) ||
        p.stops.some(
          (s) => s.optional && choices?.[s.id] === "Yes" && !p.budget?.some((t) => t.lines.some((l) => l.itemId === s.id)),
        );
      for (const line of b.lines) {
        if (!line.optional || !line.itemId || choices?.[line.itemId] !== "Yes") continue;
        if (line.groupRate !== false || line.low === undefined || line.high === undefined) {
          uncertain = true;
          continue;
        }
        low += line.low;
        high += line.high;
      }
      if (!high || !Number.isSafeInteger(high)) return "Price needed";
      return range(low, high, b.currency) + " " + b.currency + (uncertain ? " (partial)" : "");
    })
    .join(" + ");
}
export interface Frame {
  label: string;
  title: string;
  text: string;
  days?: string[];
  cover?: boolean;
  route?: boolean;
  calendar?: boolean;
  stop?: Proposal["stops"][number];
  estimate?: NonNullable<Proposal["budget"]>[number];
}
export function storyboard(p: Proposal) {
  const slides: Frame[] = [{ label: "You’re invited", title: p.title, text: tripDates(p), cover: true }];
  if (p.route.length) slides.push({ route: true, label: "Our route", title: p.route.join(" → "), text: p.summary });
  const selected = p.highlights.map((id) => p.stops.find((s) => s.id === id)).filter((s): s is Proposal["stops"][number] => !!s);
  const training = (s: Proposal["stops"][number]) => /\b(training|practice|kung fu|martial arts)\b/i.test(s.title) && !s.optional;
  const sessions = [...new Set(p.stops.filter(training).flatMap((s) => (s.date ? [s.date] : [])))].sort();
  let combined = false;
  for (const s of selected) {
    if (training(s) && sessions.length > 1) {
      if (!combined)
        slides.push({
          calendar: true,
          label: "Daily practice",
          title: (sessions.length === 2 ? "Two" : sessions.length) + " days of training",
          text: s.city || "See the sessions on each day.",
          days: sessions,
        });
      combined = true;
    } else
      slides.push({
        stop: s,
        label: s.optional ? "Optional idea" : s.city || "A highlight",
        title: s.title,
        text: s.time ? formatTime(s.time) + " local time" : "",
        days: s.date ? [s.date] : [],
      });
  }
  slides.push({ calendar: true, label: "Time away", title: commitment(p), text: tripDates(p) });
  for (const b of p.budget ?? [])
    slides.push({
      estimate: b,
      label: "Estimate for " + b.basis,
      title: priceText(b),
      text: b.note || "Optional plans cost extra.",
    });
  if (p.caveat) slides.push({ label: "Still to confirm", title: p.caveat, text: "We’ll settle this before booking." });
  slides.push({
    label: p.title,
    title: "Can you make it?",
    text: deadlineText(p) || "Let the organizer know what would work for you.",
  });
  return slides;
}
