"use client";

import type { ReactNode } from "react";
import { rowVerb, type Row } from "@/domain/derive";
import { liveComments } from "@/domain/discuss";
import { isPost, itemPhotoUrl } from "@/domain/links";
import { formatDay, formatTime, zoneName } from "@/domain/time";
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

/** "Check out: Lumina" for end rows and check-ins, else the title. */
export function rowTitle(row: Row): string {
  const verb = rowVerb(row);
  return verb ? `${verb}: ${row.item.title}` : row.item.title;
}

/** Booking status and the number of posts, links and comments. */
export function Marks({ item }: { item: Item }) {
  const links = (item.links ?? []).filter((l) => !isPost(l.kind)).length;
  const posts = (item.links ?? []).length - links;
  const comments = liveComments(item).length;
  if (!item.booking && !item.maybe && !links && !posts && !comments) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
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
  const place = item.place?.name || item.place?.address;
  const ending = row?.part === "end";
  // A check-out repeats a stay that already has its picture: a quiet tile instead.
  const src = ending || !PICTURED.has(item.kind) ? null : itemPhotoUrl(item, trip);

  return (
    <li className={`relative ${justChanged.has(item.id) ? "just-changed" : ""}`}>
      <button type="button" onClick={onOpen} data-scheduled={row ? "" : undefined} className="itinerary-stop min-h-16 w-full py-3.5 text-left hover:bg-sunken focus-visible:-outline-offset-3 sm:px-2 sm:py-4">
        {row && (
          <span className="itinerary-stop-time flex min-w-0 flex-wrap items-baseline gap-x-2 text-lg leading-tight">
            {when?.time ? <time dateTime={when.time} className="font-semibold whitespace-nowrap text-ink">{formatTime(when.time)}</time> : <span className="font-semibold text-muted">Anytime</span>}
            {zone && <span className="text-base leading-snug wrap-anywhere text-muted">{zone}</span>}
          </span>
        )}
        <span className="itinerary-stop-media"><StopMedia kind={item.kind} src={src} /></span>
        <span className="itinerary-stop-info flex min-w-0 flex-col items-start gap-1 wrap-anywhere">
          <span className="text-lg leading-snug font-bold sm:text-xl">{title}</span>
          {place && !ending && <span className="text-base leading-snug text-muted">{place}</span>}
          {!ending && <Marks item={item} />}
        </span>
        <Icon name="chevronRight" className="itinerary-stop-toggle size-5 text-muted" />
      </button>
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
