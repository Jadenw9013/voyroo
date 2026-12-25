"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { useClock } from "@/client/hooks";
import { tripCoverUrl } from "@/domain/links";
import { calendarDay } from "@/domain/derive";
import { daysBetween, tripDates } from "@/domain/time";
import type { PlannerSnapshot } from "@/domain/planner";
import type { Account } from "@/server/auth";
import type { TripSummary } from "@/server/store";
import { Icon } from "@/ui/Icon";
import { Brand } from "@/ui/Brand";
import { AccountPanel } from "../account/AccountPanel";
import { NewTripPlanner } from "./NewTripPlanner";
import "./library.css";

export function Home({ trips, serverNow, original, create = false, initialName = "", account = null, initialSnapshot = null }: {
  trips: TripSummary[]; serverNow: number; original: { id: string; name: string; claimed: boolean } | null;
  create?: boolean; initialName?: string; account?: Account | null; initialSnapshot?: PlannerSnapshot | null;
}) {
  const composer = useRef<HTMLDivElement>(null);
  const libraryFirst = trips.length > 0 && !create;

  function startPlanning() {
    const input = composer.current?.querySelector("textarea");
    input?.focus({ preventScroll: true });
    (input ?? composer.current)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
    });
  }

  const library = (
    <section id="your-trips" aria-labelledby="your-trips-title" className={libraryFirst ? "travel-library" : "travel-library after-planner"}>
      <div className="library-heading">
        {libraryFirst ? <h1 id="your-trips-title" className="display-heading">Your trips</h1> : <h2 id="your-trips-title" className="display-heading">Your trips</h2>}
        {libraryFirst && <button type="button" className="library-new" onClick={startPlanning}>
          <Icon name="plus" className="size-5" /> New trip
        </button>}
      </div>
      {trips.length ? <TripLibrary trips={trips} serverNow={serverNow} primary={libraryFirst} /> : <p className="library-empty">Trips you join or save appear here.</p>}
    </section>
  );

  return <div className="home-workspace">
    <header className="workspace-header">
      <Brand />
      <nav aria-label="Workspace" className="workspace-actions">
        {!libraryFirst && <>
          <a href="#your-trips" className="workspace-nav">Your trips</a>
          <button type="button" className="workspace-nav" onClick={startPlanning}>New trip</button>
        </>}
        <AccountPanel initialAccount={account} />
      </nav>
    </header>
    <main className="workspace-main">
      {libraryFirst && library}
      <div ref={composer} className={libraryFirst ? "library-planner" : undefined}>
        {!libraryFirst && <div className="workspace-intro">
          <div>
            {account && <p className="welcome-line">{`Your travel space, ${initialName || account.name}.`}</p>}
            <h1 className="display-heading">{create ? "Plan a new trip" : "Plan your next trip"}</h1>
            <p className="workspace-intro-copy">Tell Voyroo where you’re going or paste an itinerary to get started.</p>
          </div>
          <div className="workspace-cover cover-photo">
            <Image src="/flight-sunset-wing.jpg" alt="An airplane wing above the clouds at sunset" fill priority sizes="(max-width: 760px) 100vw, 600px" className="object-cover" />
          </div>
        </div>}
        <NewTripPlanner account={account} initialName={initialName} initialSnapshot={initialSnapshot} />
      </div>
      {!libraryFirst && library}
      {original && <Link href={`/t/${original.id}/join`} className="existing-invite"><Icon name="users" className="size-4" /><span>Joining the {original.name} trip?</span><span className="font-semibold">Open invitation</span><Icon name="chevronRight" className="size-4" /></Link>}
    </main>
  </div>;
}

function TripLibrary({ trips, serverNow, primary }: { trips: TripSummary[]; serverNow: number; primary: boolean }) {
  const now = useClock(serverNow);
  const Heading = primary ? "h2" : "h3";
  const ordered = trips.map((trip) => {
    const today = calendarDay(trip, now, trip);
    const phase = today < trip.startDate ? "upcoming" : today > trip.endDate ? "past" : "current";
    return { trip, today, phase } as const;
  }).sort((a, b) => {
    const rank = { current: 0, upcoming: 1, past: 2 };
    return rank[a.phase] - rank[b.phase] || (a.phase === "past"
      ? b.trip.endDate.localeCompare(a.trip.endDate)
      : a.trip.startDate.localeCompare(b.trip.startDate));
  });

  return <ul className="library-collection">
    {ordered.map(({ trip, today, phase }, index) => {
      const featured = index === 0;
      const current = phase === "current";
      const days = daysBetween(trip.startDate, trip.endDate) + 1;
      const duration = current ? `Day ${daysBetween(trip.startDate, today) + 1} of ${days}` : days === 1 ? "1 day" : `${days} days`;
      const status = current ? "In progress" : phase === "past" ? "Past trip" : featured ? "Up next" : "Upcoming";
      const cover = tripCoverUrl({ ...trip, destination: trip.name });
      return <li key={trip.id}>
        <Link href={`/t/${trip.id}${current ? "" : "/plan"}`} className={featured ? "library-entry library-lead" : "library-entry"}>
          <div className="library-photo cover-photo">
            <Image src={cover} alt="" fill priority={featured && primary}
              sizes={featured ? "(max-width: 700px) 100vw, 660px" : "(max-width: 700px) 32vw, 360px"}
              unoptimized={cover.startsWith("http") || cover.startsWith("/api/")} className="object-cover" />
          </div>
          <div className="library-caption">
            <p className="library-status">{status} <span aria-hidden="true">·</span> {duration}</p>
            <Heading className="display-heading">{trip.name}</Heading>
            <p className="library-dates">{tripDates(trip)}</p>
            {featured && <span className="library-open">{current ? "Open Today" : "View itinerary"} <Icon name="chevronRight" className="size-4" /></span>}
          </div>
          {!featured && <Icon name="chevronRight" className="size-5 text-accent" />}
        </Link>
      </li>;
    })}
  </ul>;
}
