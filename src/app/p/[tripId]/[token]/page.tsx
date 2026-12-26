import { PlaceImage } from "@/ui/PlaceImage";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { previewTrip } from "@/server/preview";
import { getRouteCache, lookupRoutes } from "@/server/routing";
import { dayCity, dayNotes, endpoint, endpointName, isLeg, isPlanned, rowPlace } from "@/domain/journey";
import { placePhoto } from "@/domain/placePhotos";
import { JourneySummary } from "@/features/travel/JourneySummary";
import { dayRows, ideas, nightOf, nowNext, phase, rowTitle, stayOn, tripDays, tripToday, type Row } from "@/domain/derive";
import { drivable, emergencyLines, ESSENTIAL_FIELDS } from "@/domain/essentials";
import { directionsUrl, instagramUrl, itemPhotoUrl, mapsLink, postInfo, telUrl, tripCoverUrl, whatsappUrl } from "@/domain/links";
import { dayLegs, describeLeg, routeKeys } from "@/domain/travel";
import { daysBetween, formatDay, formatDuration, formatTime, monthDay, tripDates, weekday, zoneName } from "@/domain/time";
import type { Essentials, Item, Trip, When } from "@/domain/types";
import type { TempUnit } from "@/domain/weather";
import { actionClass } from "@/ui/action";
import { KIND_CHIP, KindChip, StatusPill } from "@/ui/badges";
import { StopMedia } from "@/ui/StopMedia";
import { Brand } from "@/ui/Brand";
import { Icon, KIND_ICON, LINK_ICON } from "@/ui/Icon";
import { ShareDriver } from "@/features/share/ShareDriver";
import { ShareMap } from "@/features/share/ShareMap";
import { ShareWeatherCredit, ShareWeatherLine } from "@/features/share/ShareWeather";
import { LegRow, type Shown } from "@/features/travel/Travel";
import { PreviewUpdates } from "@/features/trip/PreviewUpdates";
import { PrintTrip } from "@/features/trip/PrintTrip";
import { storyCandidate, presentation, withAccess } from "@/features/share/presentation";
import { TripSlideshow } from "@/features/share/TripSlideshow";

export const metadata: Metadata = { title: "Trip itinerary", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Access = { tripId: string; token: string };

/**
 * The viewing link: a read-only travel guide for people coming on the trip who
 * don't edit it. During the trip it opens on now and next; then every day, each
 * stop unfolding to its directions, phone, WhatsApp, website and saved posts;
 * then the map and the essentials. Only what `publicTrip` lets through is here.
 */
export default async function PreviewPage({ params }: { params: Promise<{ tripId: string; token: string }> }) {
  await connection();
  const { tripId, token } = await params;
  const state = await previewTrip(tripId, token);
  if (!state) notFound();
  const { trip, tempUnit, readAt: now } = state;
  const access = { tripId, token };
  const today = tripToday(trip, now);
  const when = phase(trip, now);
  const days = tripDays(trip);
  const saved = ideas(trip);
  const legs = await savedLegs(trip);
  const essentials = trip.essentials && ESSENTIAL_FIELDS.some((f) => trip.essentials![f.key]?.trim()) ? trip.essentials : null;
  const sections = [
    ...(when === "during" ? [["today", "Today"]] : []),
    ["days", "Days"],
    ["map", "Map"],
    ...(essentials ? [["essentials", "Essentials"]] : []),
  ];

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <PreviewUpdates key={`${tripId}:${token}`} version={state.version} />
      <header className="border-b border-line pt-[env(safe-area-inset-top)] print:hidden">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-5 sm:px-8 lg:px-10">
          <Brand linked={false} />
          <PrintTrip />
        </div>
      </header>

      <main id="main" className="mx-auto flex max-w-6xl flex-col gap-9 px-5 pt-4 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:gap-12 sm:px-8 sm:pt-10 lg:px-10">
        <section aria-labelledby="guide-title" className="grid grid-cols-1 items-center gap-6 md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] md:gap-10 lg:gap-14">
          <div className="flex min-w-0 flex-col items-start gap-3 lg:gap-5">
            <p className="text-base font-semibold text-accent">Shared travel guide · View only</p>
            <h1 id="guide-title" className="display-heading shared-guide-title wrap-anywhere">{trip.name}</h1>
            <p className="text-lg leading-snug text-muted">
              {tripDates(trip)}
            </p>
            <TripSlideshow slides={presentation(trip, now, access)} />
          </div>
          <div className="cover-photo order-first -mx-5 aspect-[5/4] overflow-hidden bg-sunken sm:mx-0 md:order-none md:aspect-[4/3] print:hidden">
            <PlaceImage src={withAccess(tripCoverUrl(trip), access)} fallback="map" decoding="async" fetchPriority="high" className="size-full object-cover" />
          </div>
        </section>

        <nav aria-label="On this page" className="-mt-3 border-y border-line print:hidden">
          <ul className="flex flex-wrap gap-x-2 sm:gap-x-6">
            {sections.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="inline-flex min-h-12 items-center px-2 text-base font-semibold text-ink underline-offset-4 hover:underline sm:px-3">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {when !== "after" && <Upcoming trip={trip} today={today} now={now} when={when} />}

        <TripHighlights trip={trip} access={access} />

        <section id="days" aria-labelledby="days-title" className="flex scroll-mt-4 flex-col gap-5 sm:gap-6">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
            <h2 id="days-title" className="display-heading text-4xl leading-tight sm:text-5xl">Day by day</h2>
            <p className="max-w-sm text-base leading-snug wrap-anywhere text-muted">Times are local to {trip.destination || trip.name} unless noted.</p>
          </div>
          {days.map((d) => (
            <Day key={d} trip={trip} date={d} today={today} last={d === days.at(-1)} legs={legs} access={access} unit={tempUnit} />
          ))}
          {saved.length > 0 && (
            <section aria-labelledby="ideas-title" className="border-t border-line-strong pt-5">
              <h3 id="ideas-title" className="display-heading mb-2 text-3xl leading-tight">
                Ideas, no day yet
              </h3>
              <ol className="itinerary-list divide-y divide-line">
                {saved.map((item) => (
                  <Stop key={item.id} trip={trip} item={item} access={access} />
                ))}
              </ol>
            </section>
          )}
          <ShareWeatherCredit tripId={tripId} token={token} />
        </section>

        <section id="map" aria-labelledby="map-title" className="flex scroll-mt-4 flex-col gap-3 print:hidden">
          <h2 id="map-title" className="display-heading text-4xl leading-tight">
            Map
          </h2>
          <ShareMap trip={trip} photo={access} />
        </section>

        {essentials && <EssentialsSection e={essentials} />}

        <footer className="flex flex-col gap-1 border-t border-line pt-6 text-sm text-muted print:hidden">
          <p>
            Have the passcode?{" "}
            <a href={`/t/${encodeURIComponent(tripId)}/join`} className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2">
              Join to edit
            </a>
          </p>
          <p>Shared with Voyroo. <a href="/places/credits.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold underline">Photo credits</a></p>
        </footer>
      </main>
    </div>
  );
}

/** Road times the group's phones have already looked up: free to show, and nothing new is asked of the route service. */
async function savedLegs(trip: Trip): Promise<Map<string, Shown>> {
  const out = new Map<string, Shown>();
  try {
    const { routes } = await lookupRoutes(routeKeys(trip), { cache: getRouteCache(), router: null, allow: async () => false });
    for (const d of tripDays(trip)) {
      for (const leg of dayLegs(trip, d)) {
        const route = routes[leg.key];
        const info = route ? describeLeg(leg, route) : null;
        if (info) out.set(`${d}:${leg.toKey}`, { leg, info });
      }
    }
  } catch {
    // No road times: the days read fine without them.
  }
  return out;
}

/** Feature one stop of each kind so the photos show different parts of the trip. */
function TripHighlights({ trip, access }: { trip: Trip; access: Access }) {
  const candidates = trip.items.flatMap((item) => {
    const date = item.start?.date;
    const place = (item.place?.name || item.place?.address)?.trim();
    if (!date || date < trip.startDate || date > trip.endDate || !place || item.maybe || (item.kind !== "stay" && !storyCandidate(item))) return [];
    if (/\b(TBD|TBA|unknown)\b/i.test(`${item.title} ${place}`)) return [];
    const illustrated = !!placePhoto({ title: item.title, place, near: item.city, dest: trip.destination, kind: item.kind });
    return [{ item, date, place: place.toLowerCase(), illustrated }];
  }).sort((a, b) => Number(b.illustrated) - Number(a.illustrated) || a.date.localeCompare(b.date));

  const highlights: typeof candidates = [];
  const places = new Set<string>();
  for (const kind of ["activity", "food", "stay"] as const) {
    const candidate = candidates.find(({ item, place }) => item.kind === kind && !places.has(place));
    if (!candidate) continue;
    highlights.push(candidate);
    places.add(candidate.place);
  }
  if (!highlights.length) return null;
  highlights.sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section aria-labelledby="highlights-title" className="cover-photo min-w-0 print:hidden">
      <h2 id="highlights-title" className="display-heading mb-4 text-4xl leading-tight">Trip highlights</h2>
      <ul className={highlights.length === 1
        ? "max-w-md"
        : "no-scrollbar -mx-5 grid snap-x snap-mandatory auto-cols-[84%] grid-flow-col gap-4 overflow-x-auto scroll-px-5 px-5 pb-1 md:mx-0 md:auto-cols-auto md:grid-flow-row md:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] md:gap-6 md:overflow-visible md:px-0"}>
        {highlights.map(({ item, date }) => (
          <li key={item.id} className="min-w-0 snap-start">
            <a href={`#item-${item.id}`} className="group flex h-full flex-col border-b border-line pb-3 focus-visible:-outline-offset-3">
              <span className="relative block aspect-[4/3] overflow-hidden bg-sunken">
                <PlaceImage src={withAccess(itemPhotoUrl(item, trip), access)} fallback={KIND_ICON[item.kind]} loading="lazy" decoding="async" className="size-full object-cover" />
              </span>
              <span className="mt-3 flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <time dateTime={date} className="block text-base text-muted">{formatDay(date)}</time>
                  <span className="display-heading mt-0.5 block text-2xl leading-tight wrap-anywhere group-hover:underline group-hover:underline-offset-4">{item.title}</span>
                </span>
                <Icon name="chevronRight" className="mt-1 size-5 shrink-0 text-muted" />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "7:00 PM", plus the zone when it isn't the trip's. */
function timeWords(when: When | null | undefined, trip: Trip): string | null {
  if (!when?.time) return null;
  return when.tz && when.tz !== trip.tz ? `${formatTime(when.time)} ${zoneName(when.tz).replace(/ Time$/, "")}` : formatTime(when.time);
}


function statusOf(item: Item) {
  if (item.booking?.state === "booked") return <StatusPill status="booked" plain />;
  if (item.booking?.state === "todo") return <StatusPill status="todo" plain />;
  return null;
}

/** Now and next today (or, before the trip, the first thing), and tonight's bed, with what you need to get there. */
function Upcoming({ trip, today, now, when }: { trip: Trip; today: string; now: number; when: "before" | "during" }) {
  const day = when === "during" ? today : trip.startDate;
  const nn = when === "during" ? nowNext(trip, now) : null;
  const first = dayRows(trip, day).find((r) => r.at !== null && isPlanned(r.item)) ?? null;
  const row = nn ? (nn.now ?? nn.next) : first;
  const label = nn?.now ? "Now" : nn?.next ? (nn.next.when.date !== day ? `Next · ${formatDay(nn.next.when.date)}` : "Next") : "First up";
  const until = when === "before" ? (daysBetween(today, trip.startDate) === 1 ? "tomorrow" : `in ${daysBetween(today, trip.startDate)} days`) : !nn?.now && nn?.minutesToNext != null && nn.minutesToNext >= 0 ? `in ${formatDuration(nn.minutesToNext)}` : null;
  const stay = when === "during" ? stayOn(trip, today) : null;
  return (
    <section id="today" aria-labelledby="today-title" className="flex scroll-mt-4 flex-col gap-4">
      <h2 id="today-title" className="display-heading text-4xl leading-tight">
        {when === "during" ? `Today, ${weekday(today, true)} ${monthDay(today)}` : "Before you go"}
      </h2>
      {row ? (
        <Ticket trip={trip} row={row} label={label} until={until} />
      ) : (
        <p className="text-base text-muted">Nothing else planned for today.</p>
      )}
      {stay && stay.id !== row?.item.id && <Tonight trip={trip} stay={stay} day={today} />}
    </section>
  );
}

function Ticket({ trip, row, label, until }: { trip: Trip; row: Row; label: string; until: string | null }) {
  const item = row.item;
  const place = endpointName(item, row.part);
  const dir = directionsUrl(endpoint(item, row.part), trip);
  const c = item.contact;
  const zone = row.when.tz && row.when.tz !== trip.tz ? zoneName(row.when.tz) : null;
  return (
    <div className="border-l-2 border-accent bg-ticket text-on-ticket">
      <a href={`#item-${item.id}${row.part === "end" ? "-end" : ""}`} className="grid gap-3 px-4 py-5 hover:underline hover:underline-offset-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-center sm:gap-6 sm:px-6">
        <span className="flex flex-col items-start gap-1">
          <span className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">
            <span>{label}</span>
            {until && <span className="tnum">· {until}</span>}
          </span>
          <time dateTime={row.when.time ?? row.when.date} className="display-heading tnum text-4xl leading-none sm:text-5xl">{row.when.time ? formatTime(row.when.time) : formatDay(row.when.date)}</time>
          {zone && <span className="text-base">{zone}</span>}
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-2xl leading-snug font-bold wrap-anywhere">{rowTitle(row)}</span>
          {place && !rowTitle(row).includes(place) && <span className="text-base wrap-anywhere">{place}</span>}
        </span>
      </a>
      {(dir || c?.phone || c?.whatsapp || (row.part === "start" && drivable(item))) && (
        <div className="mx-4 flex flex-wrap gap-2 border-t border-line py-4 sm:mx-6">
          {dir && (
            <a href={dir} target="_blank" rel="noreferrer" className={actionClass("ticket")}>
              <Icon name="directions" className="size-5" />
              Directions
            </a>
          )}
          {c?.phone && (
            <a href={telUrl(c.phone)} className={actionClass("ticket")}>
              <Icon name="phone" className="size-5" />
              Call
            </a>
          )}
          {c?.whatsapp && (
            <a href={whatsappUrl(c.whatsapp)} target="_blank" rel="noreferrer" className={actionClass("ticket")}>
              <Icon name="whatsapp" className="size-5" />
              WhatsApp
            </a>
          )}
          {row.part === "start" && drivable(item) && <ShareDriver item={item} trip={{ tz: trip.tz, destination: trip.destination }} tone="ticket" />}
        </div>
      )}
    </div>
  );
}

function Tonight({ trip, stay, day }: { trip: Trip; stay: Item; day: string }) {
  const n = nightOf(stay, day);
  return (
    <section aria-labelledby="tonight-title" className="flex flex-col gap-2 border-b border-line pb-5">
      <h3 id="tonight-title" className="text-lg font-bold">
        Tonight{isLeg(stay) && " · In transit"}
        {n && n.of > 1 && <span className="font-semibold text-muted">, night {n.night} of {n.of}</span>}
      </h3>
      <a href={`#item-${stay.id}`} className="flex items-start gap-3 py-2 hover:bg-sunken">
        <KindChip kind={stay.kind} />
        <span className="min-w-0 flex-1 pt-1 wrap-anywhere">
          <span className="block text-lg leading-snug font-semibold">{stay.title}</span>
          {(stay.place?.address || stay.place?.name) && <span className="block text-base text-muted">{stay.place.address || stay.place.name}</span>}
        </span>
      </a>
      <Actions trip={trip} item={stay} part="start" />
    </section>
  );
}

function Day({ trip, date, today, last, legs, access, unit }: { trip: Trip; date: string; today: string; last: boolean; legs: Map<string, Shown>; access: Access; unit: TempUnit }) {
  const rows = dayRows(trip, date);
  const city = dayCity(trip, date);
  const stay = last ? null : stayOn(trip, date);
  const n = stay ? nightOf(stay, date) : null;
  return (
    <section id={`day-${date}`} aria-labelledby={`day-${date}-title`} className="grid scroll-mt-4 content-start gap-3 border-t border-line-strong pt-5 sm:pt-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[14rem_minmax(0,1fr)] xl:gap-12">
      <div className="flex min-w-0 flex-col gap-2 pb-3 lg:pb-0">
        <h3 id={`day-${date}-title`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 lg:flex-col">
          <time dateTime={date} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 lg:flex-col">
            <span className="text-base font-semibold text-muted">{weekday(date, true)}</span>
            <span className="display-heading text-4xl leading-none lg:text-5xl">{monthDay(date)}</span>
          </time>
          {date === today && <span className="text-base font-semibold text-accent">Today</span>}
        </h3>
        {city && <p className="text-lg font-semibold wrap-anywhere text-accent">{city}</p>}
        {stay && (
          <p className="flex items-start gap-2 text-base leading-relaxed text-muted">
            <Icon name={isLeg(stay) ? "bus" : "bed"} className="mt-1 size-5 shrink-0" />
            <span className="min-w-0 wrap-anywhere">
              {isLeg(stay) && "In transit · "}{stay.title}
              {n && n.of > 1 ? `, night ${n.night} of ${n.of}` : ""}
            </span>
          </p>
        )}
        {last && <p className="text-base text-muted">Travel home</p>}
        <ShareWeatherLine tripId={access.tripId} token={access.token} date={date} unit={unit} />
      </div>
      {rows.length ? (
        <ol className="itinerary-list min-w-0 divide-y divide-line border-t border-line lg:-mt-2 lg:border-t-0">
          {rows.map((r) => (
            <FragmentRow key={r.key} leg={legs.get(`${date}:${r.key}`)}>
              <Stop trip={trip} item={r.item} row={r} access={access} />
            </FragmentRow>
          ))}
        </ol>
      ) : (
        <p className="border-t border-line py-4 text-lg text-muted lg:border-t-0">Nothing planned. A free day.</p>
      )}
    </section>
  );
}

function FragmentRow({ leg, children }: { leg?: Shown; children: ReactNode }) {
  return (
    <>
      <LegRow shown={leg} />
      {children}
    </>
  );
}

/**
 * One stop in the travel guide. It unfolds (no script needed) to the
 * place's picture, what you can do (directions, call, WhatsApp, the driver
 * card, the booking, website, Instagram), when and where, and saved posts.
 */
function Stop({ trip, item, row, access }: { trip: Trip; item: Item; row?: Row; access: Access }) {
  const ending = row?.part === "end";
  const zone = row?.when.time && row.when.tz && row.when.tz !== trip.tz ? zoneName(row.when.tz).replace(/ Time$/, "") : null;
  const place = rowPlace(item, ending);
  const notes = !ending && row ? dayNotes(trip, item.id) : undefined;
  const status = ending ? null : statusOf(item);
  const stopClass = "itinerary-stop min-h-16 py-3.5 hover:bg-sunken focus-visible:-outline-offset-3 sm:px-2 sm:py-4";
  const summary = (
    <>
      {row && (
        <span className="itinerary-stop-time flex min-w-0 flex-wrap items-baseline gap-x-2 text-lg leading-tight">
          {row.when.time ? <time dateTime={row.when.time} className="font-semibold whitespace-nowrap text-ink">{formatTime(row.when.time)}</time> : <span className="font-semibold text-muted">{item.journey?.afterId ? "After arrival" : isLeg(item) || item.kind === "stay" || item.booking ? "Time TBD" : "Anytime"}</span>}
          {zone && <span className="text-base leading-snug wrap-anywhere text-muted">{zone}</span>}
        </span>
      )}
      <span className="itinerary-stop-media">
        <StopMedia kind={item.kind} mode={item.journey?.mode} src={ending ? null : withAccess(itemPhotoUrl(item, trip), access)} />
      </span>
      <span className="itinerary-stop-info flex min-w-0 flex-col items-start gap-1 wrap-anywhere">
        <span className="text-lg leading-snug font-bold [word-break:keep-all] sm:text-xl">{row ? rowTitle(row) : item.title}</span>
        {ending && item.journey?.service && <span className="text-base font-semibold text-accent">{item.journey.service}</span>}
        {place && !(row ? rowTitle(row) : item.title).includes(place) && (!ending || isLeg(item)) && <span className="text-base leading-snug text-muted" title={!ending && !item.journey && item.kind === "flight" ? "Destination" : undefined}>{place}</span>}
        {row && !ending && item.end?.time && !isLeg(item) && item.end.date === row.when.date && <span className="tnum text-base">Until {timeWords(item.end, trip)}</span>}
        {row?.gapMinutes && <span className="text-base text-muted">{formatDuration(row.gapMinutes)} between plans</span>}
        {notes?.connection && <span className="text-base font-semibold text-accent">{formatDuration(notes.connection.minutes)} connection</span>}
        {notes?.warnings.map((message, i) => <span key={i} className="text-base text-todo">{message}</span>)}
        {status && <span className="mt-1">{status}</span>}
      </span>
      <Icon name={ending ? "chevronRight" : "chevronDown"} className="itinerary-stop-toggle size-5 text-ink group-open:rotate-180 print:hidden" />
    </>
  );
  // A check-out or landing is the same stop as its start: it reads in the day, and unfolds there.
  if (ending) {
    return (
      <li id={`item-${item.id}-end`}>
        <a href={`#item-${item.id}`} data-scheduled="" className={stopClass}>
          {summary}
        </a>
      </li>
    );
  }
  const showPhoto = item.kind !== "flight" && item.kind !== "transport";
  const posts = item.links ?? [];
  return (
    <li>
      <details id={`item-${item.id}`} className="group scroll-mt-4 target:bg-sunken">
        <summary data-scheduled={row ? "" : undefined} className={`${stopClass} cursor-pointer list-none group-open:border-b group-open:border-line [&::-webkit-details-marker]:hidden`}>
          {summary}
        </summary>
        <div className="flex flex-col gap-4 border-l border-line-strong py-4 pl-4 sm:ml-2 sm:pl-5">
          {showPhoto && (
            <span className={`relative flex aspect-video max-h-72 items-center justify-center overflow-hidden ${KIND_CHIP[item.kind]}`}>
              <Icon name={KIND_ICON[item.kind]} className="size-8" />
              <PlaceImage src={withAccess(itemPhotoUrl(item, trip), access)} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
            </span>
          )}
          <JourneySummary item={item} trip={trip} />
          <Actions trip={trip} item={item} part={row?.part ?? "idea"} />
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-base leading-relaxed wrap-anywhere [&>dt]:font-semibold">
            <dt className="text-muted">When</dt>
            <dd>{whenWords(item, trip)}</dd>
            {(item.place?.name || item.place?.address) && (
              <>
                <dt className="text-muted">Where</dt>
                <dd className="min-w-0 break-words">{[item.place.name, item.place.address].filter(Boolean).join(", ")}</dd>
              </>
            )}
            {typeof item.peakM === "number" && (
              <>
                <dt className="text-muted">Highest point</dt>
                <dd className="tnum">{item.peakM.toLocaleString("en-US")} m</dd>
              </>
            )}
            {item.sleepsHere && item.kind !== "stay" && (
              <>
                <dt className="text-muted">Night</dt>
                <dd>Overnight here</dd>
              </>
            )}
            {item.maybe && (
              <>
                <dt className="text-muted">Status</dt>
                <dd>
                  <StatusPill status="maybe" plain />
                </dd>
              </>
            )}
          </dl>
          {posts.length > 0 && (
            <div className="flex flex-col gap-1">
              <h4 className="text-base font-semibold text-muted">Saved posts</h4>
              <ul className="flex flex-col">
                {posts.map((l) => {
                  const site = postInfo(l.url)?.platform;
                  const name = site === "tiktok" ? "TikTok" : site === "youtube" ? "YouTube" : "Instagram";
                  return (
                    <li key={l.id}>
                      <a href={l.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-3 rounded-xl text-base hover:bg-sunken">
                        <Icon name={LINK_ICON[l.kind]} className="size-5 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">Watch on {name}</span>
                          {l.title && <span className="block text-base wrap-anywhere text-muted">{l.title}</span>}
                        </span>
                        <Icon name="external" className="size-4 shrink-0 text-muted" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

/** What you can do with a stop, in words. Only what this page may show: no codes, no emails. */
function Actions({ trip, item, part }: { trip: Trip; item: Item; part: Row["part"] | "idea" }) {
  const place = endpoint(item, part === "end" ? "end" : "start");
  const dir = directionsUrl(place, trip);
  const map = !dir ? mapsLink(place, trip) : null;
  const c = item.contact;
  const b = item.booking;
  const links: ReactNode[] = [];
  if (dir)
    links.push(
      <a key="dir" href={dir} target="_blank" rel="noreferrer" className={actionClass()}>
        <Icon name="directions" className="size-5" />
        Directions
      </a>,
    );
  if (map)
    links.push(
      <a key="map" href={map} target="_blank" rel="noreferrer" className={actionClass()}>
        <Icon name="pin" className="size-5" />
        Open in Maps
      </a>,
    );
  if (c?.phone)
    links.push(
      <a key="call" href={telUrl(c.phone)} className={actionClass()}>
        <Icon name="phone" className="size-5" />
        Call
      </a>,
    );
  if (c?.whatsapp)
    links.push(
      <a key="wa" href={whatsappUrl(c.whatsapp)} target="_blank" rel="noreferrer" className={actionClass()}>
        <Icon name="whatsapp" className="size-5" />
        WhatsApp
      </a>,
    );
  if (drivable(item)) links.push(<ShareDriver key="driver" item={item} trip={{ tz: trip.tz, destination: trip.destination }} />);
  if (b?.url)
    links.push(
      <a key="book" href={b.url} target="_blank" rel="noreferrer" className={actionClass()}>
        <Icon name="ticket" className="size-5" />
        {b.state === "booked" ? "Booking page" : "Book online"}
      </a>,
    );
  if (c?.website)
    links.push(
      <a key="web" href={c.website} target="_blank" rel="noreferrer" className={actionClass()}>
        <Icon name="globe" className="size-5" />
        Website
      </a>,
    );
  if (c?.instagram)
    links.push(
      <a key="ig" href={instagramUrl(c.instagram)} target="_blank" rel="noreferrer" className={actionClass()}>
        <Icon name="instagram" className="size-5" />
        Instagram
      </a>,
    );
  return links.length ? <div className="flex flex-wrap gap-2">{links}</div> : null;
}

/** "Wed Nov 25, 2:00 PM. Check out Thu Nov 26, 10:00 AM." */
function whenWords(item: Item, trip: Trip): string {
  if (!item.start) return "No day yet";
  const start = `${formatDay(item.start.date)}${timeWords(item.start, trip) ? `, ${timeWords(item.start, trip)}` : ""}`;
  if (!item.end) return start;
  const lead = item.kind === "stay" ? "Check out" : item.kind === "flight" ? "Lands" : "Until";
  const end = item.end.date === item.start.date ? (timeWords(item.end, trip) ?? "") : `${formatDay(item.end.date)}${timeWords(item.end, trip) ? `, ${timeWords(item.end, trip)}` : ""}`;
  return end ? `${start}. ${lead} ${end}` : start;
}

/** The trip's essentials, as the group wrote them. Numbers ring only once someone checked them. */
function EssentialsSection({ e }: { e: Essentials }) {
  const checked = !!e.checkedOn;
  return (
    <section id="essentials" aria-labelledby="essentials-title" className="flex scroll-mt-4 flex-col gap-3">
      <h2 id="essentials-title" className="display-heading text-4xl leading-tight">
        Essentials
      </h2>
      <p className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${checked ? "bg-ok-soft text-ok" : "border border-todo bg-todo-soft text-todo"}`}>
        <Icon name={checked ? "check" : "clock"} className="mt-0.5 size-4 shrink-0" />
        <span>
          {checked ? (
            <>
              <span className="font-bold">Checked by the group on {formatDay(e.checkedOn!)}.</span> Rules change: verify before you go.
            </>
          ) : (
            <>
              <span className="font-bold">Verify before you go.</span> No one in the group has checked these yet.
            </>
          )}
        </span>
      </p>
      <dl className="flex flex-col divide-y divide-line">
        {ESSENTIAL_FIELDS.filter((f) => e[f.key]?.trim()).map((f) => (
          <div key={f.key} className="py-2.5">
            <dt className="text-sm font-bold text-muted">
              {f.label}
              {f.key === "embassy" && e.nationality ? ` (${e.nationality})` : ""}
              {f.key === "entry" && e.nationality ? ` for ${e.nationality} passports` : ""}
            </dt>
            <dd className="mt-0.5 text-base whitespace-pre-line">
              {f.key === "emergency" ? (
                <ul className="flex flex-col gap-1">
                  {emergencyLines(e.emergency).map((line, i) =>
                    typeof line === "string" ? (
                      <li key={i}>{line}</li>
                    ) : (
                      <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span>{line.label}</span>
                        {checked ? (
                          <a href={telUrl(line.number)} className="tnum inline-flex min-h-11 items-center gap-1.5 font-bold text-accent">
                            <Icon name="phone" className="size-4" />
                            {line.number}
                          </a>
                        ) : (
                          <span className="tnum font-bold">{line.number}</span>
                        )}
                      </li>
                    ),
                  )}
                </ul>
              ) : (
                e[f.key]
              )}
            </dd>
          </div>
        ))}
      </dl>
      {!!e.sources?.length && (
        <div>
          <p className="text-sm font-bold text-muted">Sources</p>
          <ul className="flex flex-wrap gap-x-3">
            {e.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent underline underline-offset-2">
                  {s.title || new URL(s.url).hostname.replace(/^www\./, "")}
                  <Icon name="external" className="size-4" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
