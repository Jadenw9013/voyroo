import { endpointName, isLeg } from "./journey";
import { addDays, instantOf } from "./time";
import type { Trip, When } from "./types";

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
const day = (date: string) => date.replaceAll("-", "");
const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/[,;]/g, "\\$&");

// RFC 5545 §3.1 counts UTF-8 octets, not characters. Never split a local-script character.
function fold(line: string) {
  const encoder = new TextEncoder();
  let size = 0;
  let result = "";
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > 75) { result += "\r\n "; size = 1; }
    result += ch;
    size += n;
  }
  return result;
}

/** Personal, one-way schedule export. No invitations, alarms, private notes, guest names or booking references. */
export function calendarFile(trip: Trip, savedAt: number): string {
  const local = (w: When) => [w.date, w.time || "time to confirm", w.tz ?? trip.tz, w.fold].filter(Boolean).join(" ");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Voyroo//Trip itinerary//EN", "CALSCALE:GREGORIAN"];
  for (const item of trip.items) {
    if (!item.start || item.stage === "cancelled" || item.maybe) continue;
    const start = item.stay?.checkIn ?? item.start;
    const end = item.stay?.checkOut ?? item.end;
    const a = instantOf(start, trip.tz);
    const b = instantOf(end, trip.tz);
    const departure = endpointName(item, "start");
    const arrival = endpointName(item, "end");
    const description = [
      (isLeg(item) ? "Depart " : "Start ") + local(start),
      end && (isLeg(item) ? "Arrive " : "End ") + local(end),
      item.journey?.target && "Target arrival only " + local(item.journey.target),
      isLeg(item) && arrival && "Destination " + arrival,
    ].filter(Boolean).join("\n");
    lines.push("BEGIN:VEVENT", "UID:" + escape(item.id + "." + trip.id + "@voyroo.com"), "DTSTAMP:" + utc(savedAt), "CLASS:PRIVATE");
    if (a !== null) {
      lines.push("DTSTART:" + utc(a));
      if (b !== null && b > a) lines.push("DTEND:" + utc(b));
    } else {
      // An unknown hour is a non-blocking reminder for that local day.
      lines.push("DTSTART;VALUE=DATE:" + day(start.date));
      lines.push("DTEND;VALUE=DATE:" + day(end && end.date > start.date ? end.date : addDays(start.date, 1)));
    }
    if (a === null || item.freeTime || item.kind === "stay") lines.push("TRANSP:TRANSPARENT");
    if (item.booking?.state !== "booked") lines.push("STATUS:TENTATIVE");
    lines.push("SUMMARY:" + escape(item.title), "DESCRIPTION:" + escape(description));
    if (departure) lines.push("LOCATION:" + escape(departure));
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
