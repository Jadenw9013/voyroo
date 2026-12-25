import { endpointName, isLeg, journeyDuration, modeLabel } from "@/domain/journey";
import { formatDay, formatTime, zoneName } from "@/domain/time";
import type { Item, Trip, When } from "@/domain/types";

function localTime(when: When | null | undefined, trip: Trip) {
  if (!when) return "Time to confirm";
  const time = when.time ? formatTime(when.time) : "Time to confirm";
  const fold = when.fold ? ` (${when.fold === "later" ? "second" : "first"})` : "";
  return `${formatDay(when.date)} · ${time}${fold} · ${zoneName(when.tz ?? trip.tz)}`;
}

/** Uses only the fields provided by the caller. The guide supplies its public projection. */
export function JourneySummary({ item, trip, onOpen }: { item: Item; trip: Trip; onOpen?: (next: Item) => void }) {
  const j = item.journey;
  if (!isLeg(item)) return null;
  const duration = journeyDuration(item, trip.tz);
  const previous = j?.afterId ? trip.items.find((i) => i.id === j.afterId) : null;
  const next = trip.items.find((i) => i.journey?.afterId === item.id && i.stage !== "cancelled");
  return <div className="flex min-w-0 flex-col gap-3 text-base leading-snug wrap-anywhere">
    <p className="font-semibold text-accent">{[j ? modeLabel[j.mode] : item.kind === "flight" ? "Flight" : "Transfer", j?.service, duration].filter(Boolean).join(" · ")}</p>
    {previous && <p>After arrival of {previous.journey?.service ?? previous.title}</p>}
    {(["start", "end"] as const).map((side) => {
      const place = endpointName(item, side);
      const address = (side === "start" ? j?.origin : j?.destination)?.address;
      return <div key={side} className="border-l-2 border-line-strong pl-3">
        <p className="font-bold">{side === "start" ? "Depart" : "Arrive"}{place && ` · ${place}`}</p>
        {address && !place.includes(address) && <p>{address}</p>}
        <p className="tnum text-muted">{localTime(item[side], trip)}</p>
      </div>;
    })}
    {j?.target && <p>Target arrival · {localTime(j.target, trip)}</p>}
    {j?.pickup && <p><strong>Pickup</strong> · {j.pickup}</p>}
    {j?.transfer && <p className="whitespace-pre-line">{j.transfer}</p>}
    {next && <p>Next pickup · {onOpen
      ? <button type="button" className="min-h-11 text-left font-semibold text-accent underline" onClick={() => onOpen(next)}>{next.title}</button>
      : next.title}{next.journey?.pickup && ` · ${next.journey.pickup}`}</p>}
    {j?.bundleId && <p>Shared ticket · {j.bundleId}</p>}
    {j?.overnight != null && <p>{j.overnight ? "Sleeping in transit" : "Accommodation needed"}</p>}
  </div>;
}
