"use client";

import Image from "next/image";
import { Fragment, useEffect, useRef, useState } from "react";
import { dayRows, nightOf, nights, nowNext, phase, stayOn, toBook, tripDays, tripToday, type Row } from "@/domain/derive";
import { dayCity, endpoint, isLeg, isPlanned } from "@/domain/journey";
import { directionsUrl, telUrl, tripCoverUrl, whatsappUrl } from "@/domain/links";
import { daysBetween, formatDay, formatDuration, formatTime, localParts, monthDay, tripDates, weekday } from "@/domain/time";
import type { Item } from "@/domain/types";
import { useClock } from "@/client/hooks";
import type { View } from "@/client/router";
import { useTrip } from "@/client/store";
import { KindChip, StatusPill } from "@/ui/badges";
import { Icon, type IconName } from "@/ui/Icon";
import { ActionChip, btn, useCopy } from "@/ui/kit";
import { useCompose } from "../composer/Composer";
import { DriverChip, DriverSheet } from "../essentials/Driver";
import { drivable } from "@/domain/essentials";
import { DayWeatherCard } from "../weather/DayWeather";
import { AddStop, ItemRow, rowTitle, timeLabel } from "../shared";
import { LegRow, useDayLegs } from "../travel/Travel";
import { ResponseLink } from "../proposal/ResponseLink";
import { NextTask } from "../todo/NextTask";
import { FreeTime } from "./FreeTime";
import { SyncLine } from "../SyncLine";

/** The trip clock follows the destination. A selected day stays put until the traveler returns to Today. */
export function Today({ day: chosen, go, serverNow, onFind, onShare }: {
  day?: string; go: (v: View) => void; serverNow: number; onFind: () => void; onShare: () => void;
}) {
  const { trip } = useTrip();
  const nowMs = useClock(serverNow);
  const compose = useCompose();
  const today = tripToday(trip, nowMs);
  const when = phase(trip, nowMs);
  const day = chosen ?? (when === "during" ? today : trip.startDate);
  const rows = dayRows(trip, day);
  const legs = useDayLegs(day);
  const timed = rows.filter((r) => r.at !== null);
  const city = dayCity(trip, day);
  const isToday = day === today;
  const nn = isToday ? nowNext(trip, nowMs) : null;
  const ticketRow = nn ? (nn.now ?? nn.next) : day >= today ? timed.find((row) => isPlanned(row.item)) : undefined;
  const ticketLabel = nn?.now ? "Now" : nn?.next ? "Next" : "First up";
  const cover = tripCoverUrl(trip);
  const active = when === "during";
  const dayNumber = daysBetween(trip.startDate, day) + 1;
  const totalDays = daysBetween(trip.startDate, trip.endDate) + 1;
  const destinationTime = localParts(nowMs, trip.tz);
  const homeTime = trip.homeTz && trip.homeTz !== trip.tz ? localParts(nowMs, trip.homeTz) : null;
  const countdown = when === "before" && day === trip.startDate ? daysBetween(today, trip.startDate) : null;
  const stay = stayOn(trip, day);

  const stayInTicket = !!stay && ticketRow?.item.id === stay.id;
  const open = (item: Item) => go({ tab: "item", itemId: item.id });

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 md:px-0">
      <header className="flex min-w-0 items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-1 text-base font-semibold text-accent">
            {active && dayNumber >= 1 && dayNumber <= totalDays ? `Day ${dayNumber} of ${totalDays}` : tripDates(trip)}
          </p>
          <h1 className="display-heading text-4xl leading-tight wrap-anywhere sm:text-5xl">{trip.name}</h1>
          {when !== "after" && <div aria-label="Trip clocks" role="group" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-base text-muted">
            <span className="inline-flex items-center gap-1.5"><Icon name="clock" className="size-4" />{trip.tz.split("/").at(-1)?.replaceAll("_", " ")} <time className="font-bold">{formatTime(destinationTime.time)}</time></span>
            {homeTime && <span>Home <time className="font-bold">{formatTime(homeTime.time)}</time>{homeTime.date !== destinationTime.date && ` · ${weekday(homeTime.date)}`}</span>}
          </div>}
        </div>
        {active && !isToday ? (
          <button type="button" className={btn.secondary} onClick={() => go({ tab: "today" })}>Back to today</button>
        ) : (
          <div className="cover-photo relative h-20 w-[30%] max-w-80 shrink-0 overflow-hidden rounded-sm bg-sunken sm:h-28 lg:h-32">
            <Image src={cover} alt="" fill priority sizes="(min-width: 1200px) 320px, 30vw" unoptimized={cover.startsWith("http") || cover.startsWith("/api/")} className="object-cover" />
          </div>
        )}
      </header>
      <DayStrip
        days={tripDays(trip)}
        selected={day}
        today={today}
        noBed={new Set(nights(trip).filter((n) => n.date >= today && n.coverage === "missing").map((n) => n.date))}
        onPick={(d) => go({ tab: "today", day: d })}
      />

      <div className="grid grid-cols-1 items-start gap-x-10 gap-y-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          {when === "before" && day === trip.startDate && <><NextTask /><ResponseLink /></>}
          {ticketRow && (
            <Ticket
              row={ticketRow}
              label={ticketRow.when.date === day ? ticketLabel : `${ticketLabel} · ${formatDay(ticketRow.when.date)}`}
              until={countdown !== null ? (countdown === 1 ? "tomorrow" : `in ${countdown} days`) : !nn?.now && nn?.minutesToNext != null && nn.minutesToNext >= 0 ? `in ${formatDuration(nn.minutesToNext)}` : null}
              onOpen={() => open(ticketRow.item)}
            />
          )}

          {nn?.now && nn.next && (
            <button type="button" className="flex min-h-12 items-center gap-3 text-left hover:text-accent" onClick={() => open(nn.next!.item)}>
              <span className="flex-1 wrap-anywhere">
                <span className="block font-semibold text-accent">Next · {nn.next.when.date !== day && formatDay(nn.next.when.date) + " · "}{timeLabel(nn.next.when, trip)}</span>
                <span className="text-lg font-bold">{rowTitle(nn.next)}</span>
              </span>
              <Icon name="chevronRight" />
            </button>
          )}
          <TravelTools go={go} day={day} onFind={onFind} />

          {when !== "during" && (
            <button type="button" className="flex items-center gap-4 text-left hover:text-accent" aria-haspopup="dialog" onClick={onShare}>
              <Icon name="image" className="size-7 shrink-0 text-accent" />
              <span className="flex-1">
                <span className="display-heading block text-2xl">{when === "after" ? "Relive the trip" : "Pitch the trip"}</span>
                <span className="text-base text-muted">Share a photo slideshow with friends.</span>
              </span>
              <Icon name="chevronRight" />
            </button>
          )}
          {!stayInTicket && (stay || day >= today) && (
            <Tonight
              stay={stay}
              isToday={isToday}
              day={day}
              last={day === trip.endDate}
              onOpen={open}
              onFind={() => compose({ ask: true, text: `Find us a place to stay the night of ${formatDay(day)}`, day })}
              onAdd={() => compose({ day, kind: "stay", text: "" })}
            />
          )}

          {when === "before" && day === trip.startDate && <BeforeTrip onTodo={() => go({ tab: "todo" })} />}
        </div>

        <section aria-labelledby="day-title" className="flex flex-col gap-4">
          <h2 id="day-title" className="display-heading text-3xl leading-tight">
            {weekday(day, true)}, {monthDay(day)}
            {isToday && <span className="ml-2 font-sans text-base font-semibold text-muted">Today</span>}
          </h2>

          {city && <p className="text-lg font-semibold wrap-anywhere text-accent">{city}</p>}
          <DayWeatherCard date={day} />

          <div aria-label={`Everything on ${formatDay(day)}`} role="group">
            {rows.length === 0 && <p className="py-2 text-base text-muted">Nothing planned yet for this day.</p>}
            <ol className="itinerary-list divide-y divide-line border-y border-line">
              {rows.map((r) => (
                <Fragment key={r.key}>
                  <LegRow shown={legs.get(r.key)} />
                  <ItemRow row={r} item={r.item} onOpen={() => open(r.item)} />
                </Fragment>
              ))}
              <AddStop label={`Add to ${weekday(day, true)}`} onAdd={() => compose({ day })} />
            </ol>
          </div>

          {when !== "after" && day >= today && <FreeTime key={day} day={day} go={go} />}
          <SyncLine />
        </section>
      </div>
    </div>
  );
}

function DayStrip({
  days,
  selected,
  today,
  noBed,
  onPick,
}: {
  days: string[];
  selected: string;
  today: string;
  noBed: Set<string>;
  onPick: (d: string) => void;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const strip = ref.current;
    const selectedDay = strip?.querySelector<HTMLElement>("[aria-current='date']");
    if (!strip || !selectedDay) return;
    const delta = selectedDay.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    strip.scrollLeft += delta - (strip.clientWidth - selectedDay.offsetWidth) / 2;
  }, [selected]);
  return (
    <ul ref={ref} className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto border-y border-line px-4 md:mx-0 md:px-0" aria-label="Trip days">
      {days.map((d) => {
        const sel = d === selected;
        return (
          <li key={d} className="max-w-28 min-w-13 flex-1 first:ml-auto last:mr-auto">
            <button
              type="button"
              onClick={() => onPick(d)}
              aria-current={sel ? "date" : undefined}
              aria-label={`${weekday(d, true)} ${monthDay(d)}${d === today ? ", today" : ""}${noBed.has(d) ? ", nowhere to stay yet" : ""}`}
              className={`flex h-16 w-full flex-col items-center justify-center border-b-2 leading-none text-ink focus-visible:-outline-offset-3 ${sel ? "border-accent bg-accent-soft" : `${d === today ? "border-line-strong" : "border-transparent"} hover:bg-sunken`}`}
            >
              <span className="text-sm font-semibold">{weekday(d)}</span>
              <span className="display-heading mt-1 text-xl">{Number(d.slice(8))}</span>
              <span aria-hidden="true" className={`mt-1 size-1.5 rounded-full ${noBed.has(d) ? "bg-todo" : "bg-transparent"}`} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The upcoming stop, with shortcuts for directions and contact. */
function Ticket({ row, label, until, onOpen }: { row: Row; label: string; until: string | null; onOpen: () => void }) {
  const { trip } = useTrip();
  const copy = useCopy();
  const [showDriver, setShowDriver] = useState(false);
  const item = row.item;
  const stop = endpoint(item, row.part);
  const place = stop?.address || stop?.name;
  const dir = directionsUrl(stop, trip);
  const c = item.contact;
  const zone = row.when.tz && row.when.tz !== trip.tz ? timeLabel(row.when, trip)?.replace(/^[\d:]+ [AP]M /, "") : null;
  const hasDriver = row.part === "start" && drivable(item);
  return (
    <section aria-label={label} className="border-l-2 border-accent bg-ticket text-on-ticket">
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-1 px-5 pt-4 pb-5 text-left hover:underline hover:underline-offset-4">
        <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3 text-base font-bold">
          <span>{label}</span>
          {until && <span className="tnum font-semibold">{until}</span>}
        </span>
        <time className="display-heading tnum text-4xl leading-none sm:text-5xl">{row.when.time ? formatTime(row.when.time) : "Anytime"}</time>
        {zone && <span className="text-base">{zone}</span>}
        <span className="mt-2 text-xl leading-snug font-bold wrap-anywhere">{rowTitle(row)}</span>
        {place && <span className="text-base wrap-anywhere">{place}</span>}
      </button>
      {(dir || c?.phone || c?.whatsapp || item.booking?.confirmation || hasDriver) && (
        <div className="mx-5 flex flex-wrap gap-2 border-t border-line py-4">
          {dir && (
            <ActionChip icon="directions" href={dir} tone="ticket">
              Directions
            </ActionChip>
          )}
          {c?.phone && (
            <ActionChip icon="phone" href={telUrl(c.phone)} tone="ticket">
              Call
            </ActionChip>
          )}
          {c?.whatsapp && (
            <ActionChip icon="whatsapp" href={whatsappUrl(c.whatsapp)} tone="ticket">
              WhatsApp
            </ActionChip>
          )}
          {hasDriver && (
            <ActionChip icon="bus" onClick={() => setShowDriver(true)} tone="ticket">
              Show to driver
            </ActionChip>
          )}
          {item.booking?.confirmation && (
            <ActionChip icon="copy" onClick={() => copy(item.booking!.confirmation!, "Confirmation")} tone="ticket">
              <span className="sr-only">Copy confirmation </span>
              <span className="tnum">{item.booking.confirmation}</span>
            </ActionChip>
          )}
        </div>
      )}
      {showDriver && <DriverSheet item={item} onClose={() => setShowDriver(false)} />}
    </section>
  );
}

/** Where you sleep tonight, and the two things you need on the way there. */
function Tonight({
  stay,
  day,
  last,
  isToday,
  onOpen,
  onFind,
  onAdd,
}: {
  stay: Item | null;
  day: string;
  last: boolean;
  isToday: boolean;
  onOpen: (i: Item) => void;
  onFind: () => void;
  onAdd: () => void;
}) {
  const { trip } = useTrip();
  const copy = useCopy();
  const [driver, setDriver] = useState(false);
  if (last) return null;
  const night = isToday ? "Tonight" : `Night of ${monthDay(day)}`;
  if (!stay) {
    return (
      <section aria-labelledby="tonight" className="flex flex-col gap-3 border-l-2 border-todo bg-todo-soft p-4">
        <h2 id="tonight" className="flex items-center gap-2 text-base font-bold text-todo">
          <Icon name="bed" />
          {isToday ? "No stay planned for tonight" : `No stay planned for ${monthDay(day)}`}
        </h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onAdd} className={btn.secondary}>
            <Icon name="plus" />
            Add a stay
          </button>
          <button type="button" onClick={onFind} className={btn.quiet}>
            <Icon name="search" />
            Find options
          </button>
        </div>
      </section>
    );
  }
  const n = nightOf(stay, day);
  const checkIn = stay.start?.date === day && !isLeg(stay) ? timeLabel(stay.stay?.checkIn ?? stay.start, trip) : null;
  const dir = directionsUrl(stay.place, trip);
  return (
    <section aria-labelledby="tonight" className="flex flex-col gap-3">
      <h2 id="tonight" className="display-heading text-2xl">
        {night}{isLeg(stay) && " · In transit"}
        {n && n.of > 1 && <span className="font-sans text-base text-muted"> · night {n.night} of {n.of}</span>}
      </h2>
      <button type="button" onClick={() => onOpen(stay)} className="-mx-2 flex items-start gap-3 rounded-xl px-2 py-2 text-left hover:bg-sunken">
        <KindChip kind={stay.kind} />
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-snug font-semibold">{stay.title}</span>
          {(stay.place?.address || stay.place?.name) && <span className="block text-sm text-muted">{stay.place.address || stay.place.name}</span>}
          {checkIn && <span className="block text-sm text-muted">Check in {checkIn}</span>}
        </span>
        <Icon name="chevronRight" className="mt-2.5 size-4 shrink-0 text-muted" />
      </button>
      {(dir || stay.booking?.confirmation || stay.place?.address || stay.place?.name) && (
        <div className="flex flex-wrap gap-2">
          {dir && (
            <ActionChip icon="directions" href={dir}>
              Directions
            </ActionChip>
          )}
          <DriverChip item={stay} onOpen={() => setDriver(true)} />
          {stay.booking?.confirmation && (
            <ActionChip icon="copy" onClick={() => copy(stay.booking!.confirmation!, "Confirmation")}>
              <span className="sr-only">Copy confirmation </span>
              <span className="tnum">{stay.booking.confirmation}</span>
            </ActionChip>
          )}
        </div>
      )}
      {driver && <DriverSheet item={stay} onClose={() => setDriver(false)} />}
    </section>
  );
}

/** Before the trip, on day one: how much is still to book, one tap from the list. */
function BeforeTrip({ onTodo }: { onTodo: () => void }) {
  const { trip } = useTrip();
  const n = toBook(trip).length;
  if (!n) return null;
  return (
    <button type="button" onClick={onTodo} className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 text-left hover:bg-sunken">
      <StatusPill status="todo" label={`${n} to book`} />
      <span className="flex-1 text-base">before you go</span>
      <Icon name="chevronRight" className="size-4 text-muted" />
    </button>
  );
}

function TravelTools({ day, go, onFind }: { day: string; go: (v: View) => void; onFind: () => void }) {
  const actions: { label: string; icon: IconName; open: () => void }[] = [
    { label: "Bookings", icon: "ticket", open: onFind },
    { label: "Day map", icon: "map", open: () => go({ tab: "plan", section: "map", day }) },
    { label: "Expenses", icon: "wallet", open: () => go({ tab: "expenses" }) },
    { label: "Packing", icon: "backpack", open: () => go({ tab: "todo", section: "packing" }) },
  ];
  return (
    <nav aria-label="Travel shortcuts" className="@container grid grid-cols-4 divide-x divide-line border-y border-line py-2">
      {actions.map(({ label, icon, open }) => (
        <button type="button" key={label} onClick={open}
          className="flex min-h-14 flex-col items-center justify-center gap-1 text-sm font-semibold hover:bg-sunken @[36rem]:flex-row @[36rem]:gap-2 @[36rem]:text-base">
          <Icon name={icon} className="size-5 text-accent" />
          {label}
        </button>
      ))}
    </nav>
  );
}
