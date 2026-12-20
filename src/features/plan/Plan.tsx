"use client";

import { Fragment, useState } from "react";
import { dayRows, ideas, nightOf, stayOn, tripDays } from "@/domain/derive";
import { mostWanted } from "@/domain/discuss";
import { addDays, formatDay, monthDay, weekday } from "@/domain/time";
import type { Item } from "@/domain/types";
import type { PlanSection, View } from "@/client/router";
import { useTrip } from "@/client/store";
import { StatusPill } from "@/ui/badges";
import { Icon } from "@/ui/Icon";
import { btn, SectionNav } from "@/ui/kit";
import { useCompose } from "../composer/Composer";
import { IdeaFooter, IdeaSort, type IdeaOrder } from "../decide/Decide";
import { TripMap } from "../map/TripMap";
import { PostGrid, postsOf } from "../posts/Posts";
import { AddStop, ItemRow } from "../shared";
import { LegRow, useDayLegs } from "../travel/Travel";
import { SyncLine } from "../SyncLine";
import { DayWeatherLine, WeatherFootnote } from "../weather/DayWeather";
import { BookingImport } from "../bookings/BookingImport";
import { OfflineBookings } from "../bookings/OfflineBookings";
import { PastePlan } from "./PastePlan";

const SECTIONS: { id: PlanSection; label: string }[] = [
  { id: "days", label: "Days" },
  { id: "map", label: "Map" },
  { id: "ideas", label: "Ideas" },
  { id: "posts", label: "Posts" },
];

/**
 * Plan: the whole trip, in four parts named at the top. Days is one scrolling
 * list with each day's stay, weather and travel times; Map shows the same
 * places by day; Ideas are what has no day yet, with the group's votes; Posts
 * are the saved TikToks and Reels.
 */
export function Plan({ section = "days", day, go }: { section?: PlanSection; day?: string; go: (v: View) => void }) {
  const { trip, apply } = useTrip();
  const compose = useCompose();
  const [pasting, setPasting] = useState(false);
  const [ideaSort, setIdeaSort] = useState<IdeaOrder>("added");
  const open = (item: Item) => go({ tab: "item", itemId: item.id });
  const saved = ideas(trip);
  const posts = postsOf(trip);
  const days = tripDays(trip);
  const lastDay = days.at(-1) ?? trip.endDate;

  return (
    <div className="itinerary-view mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pt-4 md:px-0">
      <header>
        <h1 className="display-heading text-4xl leading-tight sm:text-5xl">Plan</h1>
        <p className="mt-1 text-base wrap-anywhere text-muted">{trip.name}</p>
      </header>
      <SectionNav label="Plan" items={SECTIONS} current={section} onPick={(id) => go({ tab: "plan", section: id })} />

      {section === "days" && (
        <section aria-label="Days" className="flex flex-col gap-6 sm:gap-8">
          <section aria-labelledby="booking-tools-title" className="@container">
            <h2 id="booking-tools-title" className="display-heading mb-3 text-3xl leading-tight">Booking tools</h2>
            <ul className="grid divide-y divide-line border-t border-line @[42rem]:grid-cols-2 @[42rem]:divide-x @[42rem]:divide-y-0">
              <li className="min-w-0"><BookingImport showDetails /></li>
              <li className="min-w-0"><OfflineBookings /></li>
            </ul>
          </section>
          {trip.items.length === 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="display-heading text-3xl leading-tight">Make this trip yours</h2>
              <p className="text-base text-muted">Start with where you sleep or how you get there. Ideas without a day go in Ideas.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => compose({ day: trip.startDate, kind: "stay" })} className={btn.primary}>
                  Add a stay
                </button>
                <button type="button" onClick={() => compose({ day: trip.startDate, kind: "flight" })} className={btn.secondary}>
                  Add a flight
                </button>
              </div>
            </div>
          )}
          {days.map((d) => (
            <Day key={d} date={d} last={d === lastDay} onOpen={open} onAdd={() => compose({ day: d })} />
          ))}
          <div className="flex flex-col items-start gap-1">
            <button
              type="button"
              onClick={() => void apply([{ op: "trip.update", set: { endDate: addDays(lastDay, 1) } }], { message: "Trip extended" })}
              className={`${btn.quiet} -ml-3`}
            >
              <Icon name="plus" className="size-4" />
              Add a day ({formatDay(addDays(lastDay, 1))})
            </button>
            <button type="button" onClick={() => setPasting(true)} className={`${btn.quiet} -ml-3`}>
              <Icon name="plan" className="size-4" />
              Paste a travel plan
            </button>
          </div>
          <WeatherFootnote />
        </section>
      )}

      {section === "map" && <TripMap variant="plan" day={day} go={go} tall />}

      {section === "ideas" && (
        <section aria-label="Ideas" className="flex flex-col gap-3">
          <p className="text-base text-muted">No day yet. Say if you&apos;re in, and see what the rest of the group thinks.</p>
          {saved.length === 0 ? (
            <p className="text-base">Nothing saved without a day. Tap Add or ask and type something with no day, or paste a link.</p>
          ) : (
            <>
              {saved.length > 1 && <IdeaSort value={ideaSort} onChange={setIdeaSort} />}
              <ul className="itinerary-list divide-y divide-line border-y border-line">
                {(ideaSort === "wanted" ? mostWanted(saved) : saved).map((i) => (
                  <ItemRow key={i.id} item={i} onOpen={() => open(i)} footer={<IdeaFooter item={i} onOpen={() => open(i)} />} />
                ))}
              </ul>
            </>
          )}
          <button type="button" onClick={() => compose({})} className={`${btn.quiet} -ml-3 self-start`}>
            <Icon name="plus" />
            Save an idea
          </button>
        </section>
      )}

      {section === "posts" && (
        <section aria-label="Saved posts" className="flex flex-col gap-3">
          {posts.length === 0 ? (
            <div className="flex flex-col items-start gap-3">
              <div className="flex gap-2">
                {(["tiktok", "instagram", "youtube"] as const).map((n) => (
                  <span key={n} className="flex size-11 items-center justify-center rounded-xl bg-sunken">
                    <Icon name={n} />
                  </span>
                ))}
              </div>
              <p className="text-base">
                <span className="font-semibold">Save the TikToks, Reels and videos that made you want to go.</span> Paste a link in Add or ask, or share it to the app from TikTok or Instagram on Android. They show up here and on the item they&apos;re about.
              </p>
              <button type="button" onClick={() => compose({})} className={btn.primary}>
                <Icon name="link" />
                Paste a link
              </button>
            </div>
          ) : (
            <PostGrid entries={posts} showItem go={go} />
          )}
        </section>
      )}

      <SyncLine />
      {pasting && <PastePlan onClose={() => setPasting(false)} />}
    </div>
  );
}

function Day({ date, last, onOpen, onAdd }: { date: string; last: boolean; onOpen: (i: Item) => void; onAdd: () => void }) {
  const { trip } = useTrip();
  const rows = dayRows(trip, date);
  const legs = useDayLegs(date);
  const stay = last ? null : stayOn(trip, date);
  const n = stay ? nightOf(stay, date) : null;
  return (
    <section id={`day-${date}`} aria-labelledby={`day-${date}-title`} className="grid scroll-mt-4 content-start gap-3 border-t border-line-strong pt-5 xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-8">
      <div className="flex min-w-0 flex-col gap-2 pb-2 xl:pb-0">
        <h2 id={`day-${date}-title`}>
          <time dateTime={date} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 xl:flex-col">
            <span className="text-base font-semibold text-muted">{weekday(date, true)}</span>
            <span className="display-heading text-4xl leading-none">{monthDay(date)}</span>
          </time>
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-muted">
          {!last &&
            (stay ? (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Icon name="bed" className="size-4 shrink-0" />
                <span className="min-w-0 wrap-anywhere">
                  {stay.title}
                  {n && n.of > 1 ? `, night ${n.night} of ${n.of}` : ""}
                </span>
              </span>
            ) : (
              <StatusPill status="missing" label="No place to stay yet" />
            ))}
          {last && <span>Travel home</span>}
          <DayWeatherLine date={date} />
        </div>
      </div>
      <ol className="itinerary-list min-w-0 divide-y divide-line border-t border-line xl:-mt-2 xl:border-t-0">
        {rows.map((r) => (
          <Fragment key={r.key}>
            <LegRow shown={legs.get(r.key)} />
            <ItemRow row={r} item={r.item} onOpen={() => onOpen(r.item)} />
          </Fragment>
        ))}
        <AddStop label={`Add to ${weekday(date, true)}`} onAdd={onAdd} />
      </ol>
    </section>
  );
}
