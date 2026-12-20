"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { tripCoverUrl } from "@/domain/links";
import { formatRange } from "@/domain/time";
import type { PlannerSnapshot } from "@/domain/planner";
import type { Account } from "@/server/auth";
import { Icon } from "@/ui/Icon";
import { Brand } from "@/ui/Brand";
import { AccountPanel } from "../account/AccountPanel";
import { NewTripPlanner } from "./NewTripPlanner";

interface Summary { id: string; name: string; startDate: string; endDate: string; cover?: string }

export function Home({ trips, original, create = false, initialName = "", account = null, initialSnapshot = null }: {
  trips: Summary[]; original: { id: string; name: string; claimed: boolean } | null;
  create?: boolean; initialName?: string; account?: Account | null; initialSnapshot?: PlannerSnapshot | null;
}) {
  const composer = useRef<HTMLDivElement>(null);
  return <div className="home-workspace">
    <header className="workspace-header">
      <Brand />
      <nav aria-label="Workspace" className="flex items-center gap-2 sm:gap-6">
        <a href="#your-trips" className="workspace-nav hidden sm:flex">Your trips</a>
        <button type="button" className="workspace-nav" onClick={() => { composer.current?.scrollIntoView({ behavior: "smooth", block: "start" }); composer.current?.querySelector("textarea")?.focus(); }}>New trip</button>
        <AccountPanel initialAccount={account} />
      </nav>
    </header>
    <main className="workspace-main">
      {trips.length > 0 && !create && (
        <section aria-label="Mobile quick trips" className="mb-5 flex flex-col gap-2.5 sm:hidden">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="display-heading text-2xl">My Trips</h2>
            <a href="#your-trips" className="inline-flex min-h-11 items-center text-base font-semibold text-accent underline underline-offset-4">
              See all ({trips.length})
            </a>
          </div>
          <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
            {trips.map((trip) => <li key={trip.id} className="w-56 shrink-0 snap-start"><TripCard trip={trip} /></li>)}
          </ul>
        </section>
      )}
      <div ref={composer} className="scroll-mt-8">
        <div className="workspace-intro">
          <div>
            {account && <p className="welcome-line">{`Your travel space, ${initialName || account.name}.`}</p>}
            <h1 className="display-heading">{create ? "Plan a new trip" : "Plan your next trip"}</h1>
            <p className="workspace-intro-copy">Tell Voyroo where you’re going or paste an itinerary to get started.</p>
          </div>
          <div className="workspace-cover cover-photo">
            <Image src="/flight-sunset-wing.jpg" alt="An airplane wing above the clouds at sunset" fill priority sizes="(max-width: 760px) 100vw, 600px" className="object-cover" />
          </div>
        </div>
        <NewTripPlanner account={account} initialName={initialName} initialSnapshot={initialSnapshot} />
      </div>
      <section id="your-trips" aria-labelledby="your-trips-title" className="your-trips-section">
        <div className="flex items-end justify-between gap-3"><div><h2 id="your-trips-title">Your trips</h2><p className="text-muted">{account ? "Your plans, together in one place. Pick up where you left off." : "Trips you’ve joined on this browser."}</p></div><span className="trip-count">{trips.length} {trips.length === 1 ? "trip" : "trips"}</span></div>
        {trips.length ? <ul className="trip-library">{trips.map((trip) => <li key={trip.id}><TripCard trip={trip} /></li>)}</ul> : <p className="library-empty">Trips you join or save appear here.</p>}
        {original && <Link href={`/t/${original.id}/join`} className="existing-invite"><Icon name="users" className="size-4" /><span>Joining the {original.name} trip?</span><span className="font-semibold">Open invitation</span><Icon name="chevronRight" className="size-4" /></Link>}
      </section>
    </main>
  </div>;
}

function TripCard({ trip }: { trip: Summary }) {
  const coverSrc = tripCoverUrl({ id: trip.id, name: trip.name, destination: trip.name, cover: trip.cover });
  return (
    <Link href={`/t/${trip.id}/plan`} className="library-trip">
      <div className="library-trip-image cover-photo">
        <Image src={coverSrc} alt="" fill sizes="(max-width: 640px) 100vw, 350px" unoptimized={coverSrc.startsWith("http") || coverSrc.startsWith("/api/")} className="object-cover" />
      </div>
      <div className="library-trip-copy">
        <h3 className="display-heading">{trip.name}</h3>
        <p>{formatRange(trip.startDate, trip.endDate)}, {trip.startDate.slice(0, 4)}</p>
      </div>
      <Icon name="chevronRight" className="size-5 shrink-0 text-muted" />
    </Link>
  );
}
