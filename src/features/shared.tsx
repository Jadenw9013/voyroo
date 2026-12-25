"use client";

import type { ReactNode } from "react";
import { rowTitle, type Row } from "@/domain/derive";
import { dayNotes, isLeg, journeyDuration, modeLabel, rowPlace } from "@/domain/journey";
import { JourneySummary } from "./travel/JourneySummary";
import { liveComments } from "@/domain/discuss";
import { isPost, itemPhotoUrl } from "@/domain/links";
import { formatDay, formatDuration, formatTime, zoneName } from "@/domain/time";
import type { Item, Trip, When } from "@/domain/types";
import { useTrip } from "@/client/store";
import { StatusPill } from "@/ui/badges";
import { PICTURED, StopMedia } from "@/ui/StopMedia";
import { Icon } from "@/ui/Icon";

/** "7:00 PM", plus the zone in words when it isn't the trip's ("11:30 AM Pacific Time"). */
export function timeLabel(when: When | null | undefined, trip: Pick<Trip, "tz">): string | null {
  if (!when?.time) return null;
  const t = formatTime(when.time);
  return when.tz && when.tz !== trip.tz ? `${t} ${zoneName(when.tz)}` : t;
}

/** "Thu Nov 26, 7:00 PM" or "Thu Nov 26". */
export function whenLabel(when: When | null | undefined, trip: Pick<Trip, "tz">): string {
  if (!when) return "No day yet";
  const t = timeLabel(when, trip);
  return t ? `${formatDay(when.date)}, ${t}` : formatDay(when.date);
}

export { rowTitle };

/** Booking status and the number of posts, links and comments. */
export function Marks({ item }: { item: Item }) {
  const links = (item.links ?? []).filter((l) => !isPost(l.kind)).length;
  const posts = (item.links ?? []).length - links;
  const comments = liveComments(item).length;
  if (item.stage === "cancelled") return <span className="font-semibold text-todo">Canceled</span>;
  if (!item.booking && !item.maybe && !links && !posts && !comments && !item.stage) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {!item.booking && item.stage === "proposed" && <span className="font-semibold text-muted">Proposed</span>}
      {item.stage === "requested" && item.booking?.state !== "booked" && <span className="font-semibold text-todo">Quote requested</span>}
      {item.booking?.state === "booked" && <StatusPill status="booked" plain />}
      {item.booking?.state === "todo" && <StatusPill status="todo" plain />}
      {item.maybe && <StatusPill status="maybe" plain />}
      {posts > 0 && (
        <span className="inline-flex items-center gap-1 text-sm text-muted">
          <Icon name="image" className="size-4" />
          {posts}
          <span className="sr-only">{posts === 1 ? "post" : "posts"}</span>
        </span>
      )}
      {links > 0 && (
        <span className="inline-flex items-center gap-1 text-sm text-muted">
          <Icon name="link" className="size-4" />
          {links}
          <span className="sr-only">{links === 1 ? "link" : "links"}</span>
        </span>
      )}
      {comments > 0 && (
        <span className="inline-flex items-center gap-1 text-sm text-muted">
          <Icon name="message" className="size-4" />
          {comments}
          <span className="sr-only">{comments === 1 ? "comment" : "comments"}</span>
        </span>
      )}
    </span>
  );
}

/**
 * One line in a day or a list, with the time above the title in narrow columns.
 * The whole row opens the item; deleting lives on the item's page,
 * away from the thumb's path. `footer` sits under it, outside the tap target.
 */
export function ItemRow({ row, item, onOpen, footer }: { row?: Row; item: Item; onOpen: () => void; footer?: ReactNode }) {
  const { trip, justChanged } = useTrip();
  const when = row ? row.when : item.start;
  const zone = when?.time && when.tz && when.tz !== trip.tz ? zoneName(when.tz).replace(/ Time$/, "") : null;
  const title = row ? rowTitle(row) : item.title;
  const ending = row?.part === "end";
  const place = rowPlace(item, ending);
  const notes = row && !ending ? dayNotes(trip, item.id) : undefined;
  const leg = isLeg(item);
  const transfer = item.journey?.transfer;
  const service = item.journey?.service;
  const duration = leg ? journeyDuration(item, trip.tz) : null;
  const after = item.journey?.afterId ? trip.items.find((i) => i.id === item.journey?.afterId) : undefined;
  const expanded = row && !ending && (leg || item.notes || item.place?.address || item.stay?.unit || item.checklist?.length);
  // A check-out repeats a stay that already has its picture: a quiet tile instead.
  const src = ending || !PICTURED.has(item.kind) ? null : itemPhotoUrl(item, trip);

  return (
    <li className={`relative ${justChanged.has(item.id) ? "just-changed" : ""}`}>
      {row?.gapMinutes && <p className="pt-2 text-base text-muted">{formatDuration(row.gapMinutes)} between plans</p>}
      {notes?.connection && <p className="pt-2 text-base font-semibold text-accent">{formatDuration(notes.connection.minutes)} connection · {notes.connection.from.journey?.service ?? notes.connection.from.title}</p>}
      {notes?.warnings.map((message, i) => <p key={i} className="pt-2 text-base font-semibold wrap-anywhere text-todo">{message}</p>)}
      <button type="button" onClick={onOpen} data-scheduled={row ? "" : undefined} className="itinerary-stop min-h-16 w-full py-3.5 text-left hover:bg-sunken focus-visible:-outline-offset-3 sm:px-2 sm:py-4">
        {row && (
          <span className="itinerary-stop-time flex min-w-0 flex-wrap items-baseline gap-x-2 text-lg leading-tight">
            {when?.time ? <time dateTime={when.time} className="font-semibold whitespace-nowrap text-ink">{formatTime(when.time)}</time> : <span className="font-semibold text-muted">{after ? "After arrival" : leg || item.kind === "stay" || item.booking ? "Time TBD" : "Anytime"}</span>}
            {zone && <span className="text-base leading-snug wrap-anywhere text-muted">{zone}</span>}
          </span>
        )}
        <span className="itinerary-stop-media"><StopMedia kind={item.kind} mode={item.journey?.mode} src={src} /></span>
        <span className="itinerary-stop-info flex min-w-0 flex-col items-start gap-1 wrap-anywhere">
          <span className="text-lg leading-snug font-bold [word-break:keep-all] sm:text-xl">{title}</span>
          {row && !ending && item.end?.time && !leg && item.end.date === row.when.date && <span className="tnum text-base font-semibold">Until {timeLabel(item.end, trip)}</span>}
          {leg && !ending && <span className="text-base font-semibold text-accent">{[item.journey ? modeLabel[item.journey.mode] : "", item.journey?.service && !title.includes(item.journey.service) ? item.journey.service : "", duration, when?.time && when.time < "07:00" ? "Early departure" : ""].filter(Boolean).join(" · ")}</span>}
          {ending && service && !title.includes(service) && <span className="text-base font-semibold text-accent">{service}</span>}
          {place && !title.includes(place) && (!ending || leg) && <span className="text-base leading-snug text-muted" title={!ending && !item.journey && item.kind === "flight" ? "Destination" : undefined}>{place}</span>}
          {after && !ending && <span className="text-base text-muted">After {after.journey?.service || after.title}</span>}
          {!ending && item.journey?.target && <span className="text-base">Target arrival · {timeLabel(item.journey.target, trip) ?? formatDay(item.journey.target.date)}</span>}
          {!ending && item.journey?.pickup && <span className="text-base font-semibold">Pickup · {item.journey.pickup}</span>}
          {!ending && transfer && transfer.replace(/^\d{1,2}:\d\d\s+/, "").trim() !== title && <span className="text-base text-muted">{transfer}</span>}
          {!ending && <Marks item={item} />}
        </span>
        <Icon name="chevronRight" className="itinerary-stop-toggle size-5 text-muted" />
      </button>
      {expanded && <details className="group -mt-2 ml-[3.25rem] min-w-0 pb-2 sm:ml-[3.75rem] @xl:ml-[11.5rem]">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold text-accent [&::-webkit-details-marker]:hidden">
          <Icon name="chevronDown" className="size-4 group-open:rotate-180" />
          {leg ? "Journey details" : "Details"}<span className="sr-only"> for {title}</span>
        </summary>
        <div className="flex flex-col gap-2 border-l border-line-strong pb-3 pl-4 wrap-anywhere">
          {leg && <JourneySummary item={item} trip={trip} />}
          {!leg && item.place?.address && <p>{item.place.address}</p>}
          {item.stay?.unit && <p>{item.stay.unit}</p>}
          {item.notes && <p className="whitespace-pre-line">{item.notes}</p>}
          {item.checklist?.filter((task) => !task.done).map((task) => <p key={task.id}>{task.text}</p>)}
        </div>
      </details>}
      {footer}
    </li>
  );
}

/** The last row in each day adds another stop. */
export function AddStop({ label, onAdd }: { label: string; onAdd: () => void }) {
  return (
    <li>
      <button type="button" onClick={onAdd} className="flex min-h-12 w-full items-center gap-3 px-2 text-left text-base font-semibold text-accent hover:bg-sunken">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-sm border border-line-strong">
          <Icon name="plus" className="size-4" />
        </span>
        {label}
      </button>
    </li>
  );
}
