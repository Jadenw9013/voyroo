"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { TripState } from "@/domain/types";
import { tripCoverUrl } from "@/domain/links";
import { formatRange } from "@/domain/time";
import { useView, type View } from "@/client/router";
import { TripProvider, useTrip } from "@/client/store";
import type { PasscodeAccess } from "@/server/auth";
import { Avatar } from "@/ui/badges";
import { Icon, type IconName } from "@/ui/Icon";
import { ToastBar } from "@/ui/kit";
import { ComposerProvider, useCompose } from "./composer/Composer";
import { Expenses } from "./expenses/Expenses";
import { ItemPage } from "./item/ItemPage";
import { Plan } from "./plan/Plan";
import { Today } from "./today/Today";
import { Todo } from "./todo/Todo";
import { TripSettings } from "./trip/TripSettings";
import { Brand } from "@/ui/Brand";
import { ShareTrip } from "./trip/ShareTrip";
import { BookingFinder } from "./plan/BookingFinder";
import { HeldEdits } from "./HeldEdits";

export function TripApp({ tripId, initial, me, serverNow, verified, passcodeAccess }: {
  tripId: string; initial: TripState; me: string; serverNow: number; verified?: string[]; passcodeAccess: PasscodeAccess;
}) {
  return (
    <TripProvider tripId={tripId} initial={initial} me={me} serverNow={serverNow} verified={verified} passcodeAccess={passcodeAccess}>
      <ComposerProvider serverNow={serverNow}>
        <Screens tripId={tripId} serverNow={serverNow} />
      </ComposerProvider>
    </TripProvider>
  );
}

type Tab = "today" | "plan" | "todo" | "trip";

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "today", label: "Today", icon: "today" },
  { id: "plan", label: "Plan", icon: "plan" },
  { id: "todo", label: "To-do", icon: "todo" },
  { id: "trip", label: "Trip", icon: "suitcase" },
];

function Screens({ tripId, serverNow }: { tripId: string; serverNow: number }) {
  const { view, go, back } = useView(tripId);
  const active: Tab = view.tab === "item" ? "plan" : view.tab === "expenses" ? "todo" : view.tab;
  const compose = useCompose();
  const { online } = useTrip();
  const [sharing, setSharing] = useState(false);
  const [finding, setFinding] = useState(false);
  const day = view.tab === "today" || view.tab === "plan" ? view.day : undefined;
  const itemId = view.tab === "item" ? view.itemId : undefined;
  const ask = useCallback(() => compose({ ask: true, day, itemId }), [compose, day, itemId]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (document.querySelector("dialog[open]") || (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input, textarea, select, [role=textbox]")))) return;
      event.preventDefault();
      ask();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [ask]);

  // Taps work from here on. Browser tests wait for this before tapping what the server drew.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);

  // Arrived from the share sheet (/share): open the composer with what was shared.
  useEffect(() => {
    const shared = new URLSearchParams(window.location.hash.slice(1)).get("compose");
    if (!shared) return;
    window.history.replaceState(null, "", window.location.pathname);
    compose({ text: shared });
  }, [compose]);

  return (
    <div className="trip-app-shell relative min-h-dvh w-full pt-[calc(3.75rem+env(safe-area-inset-top))] md:pt-[calc(4rem+env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:pl-56 lg:pl-64">
      <TopBar onShare={() => setSharing(true)} onGo={go} onAsk={ask} />
      <Sidebar active={active} view={view} onGo={go} onFind={() => setFinding(true)} />
      <main id="main" className="mx-auto w-full max-w-6xl min-w-0 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-6 md:pt-4 md:pb-16">
        {/* One quiet line while offline, where it's seen first (the sync line at the bottom says when it was saved). */}
        {!online && (
          <p className="flex items-center gap-2 px-4 pt-3 text-sm text-muted md:px-0">
            <Icon name="offline" className="size-4 shrink-0" />
            Offline. Everything here is saved on this phone, and changes sync when you&apos;re back.
          </p>
        )}
        <HeldEdits />
        {view.tab === "today" && <Today onFind={() => setFinding(true)} onShare={() => setSharing(true)} day={view.day} go={go} serverNow={serverNow} />}
        {view.tab === "plan" && <Plan section={view.section} day={view.day} go={go} />}
        {view.tab === "todo" && <Todo go={go} />}
        {view.tab === "expenses" && <Expenses go={go} />}
        {view.tab === "trip" && <TripSettings section={view.section} />}
        {view.tab === "item" && <ItemPage key={view.itemId} itemId={view.itemId} go={go} back={() => back({ tab: "plan" })} />}
      </main>
      <BottomBar active={active} onPick={(tab) => go({ tab })} onAsk={ask} />
      {finding && <BookingFinder onClose={() => setFinding(false)} go={go} />}
      <ToastBar />
      {sharing && <ShareTrip onClose={() => setSharing(false)} />}
    </div>
  );
}

type Navigate = (view: View) => void;

function BottomBar({ active, onPick, onAsk }: { active: Tab; onPick: (t: Tab) => void; onAsk: () => void }) {
  const tab = (t: (typeof TABS)[number]) => (
    <li key={t.id} className="flex min-w-0">
      <button
        type="button" onClick={() => onPick(t.id)} aria-current={active === t.id ? "page" : undefined}
        className="flex min-h-16 w-full flex-col items-center justify-center gap-1 border-t-2 border-transparent text-sm font-semibold text-muted aria-[current=page]:border-accent aria-[current=page]:text-accent"
      >
        <Icon name={t.icon} className="size-5" />
        {t.label}
      </button>
    </li>
  );
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden">
      <ul className="mx-auto grid max-w-xl grid-cols-[1fr_1fr_1.35fr_1fr_1fr] items-stretch">
        {TABS.slice(0, 2).map(tab)}
        <li className="flex min-w-0">
          <button type="button" aria-label="Ask Voyroo" aria-haspopup="dialog" onClick={onAsk}
            className="flex w-full flex-col items-center justify-center gap-1 py-1 text-sm font-bold text-accent">
            <span className="flex h-8 w-14 items-center justify-center rounded-full bg-accent text-on-accent"><Icon name="message" /></span>
            <span>Ask<span className="hidden min-[380px]:inline"> Voyroo</span></span>
          </button>
        </li>
        {TABS.slice(2).map(tab)}
      </ul>
    </nav>
  );
}

function Sidebar({ active, view, onGo, onFind }: { active: Tab; view: View; onGo: Navigate; onFind: () => void }) {
  const { trip } = useTrip();
  const cover = tripCoverUrl(trip);
  const tools: { label: string; icon: IconName; to: View; on: boolean }[] = [
    { label: "Map", icon: "map", to: { tab: "plan", section: "map" }, on: view.tab === "plan" && view.section === "map" },
    { label: "Ideas", icon: "idea", to: { tab: "plan", section: "ideas" }, on: view.tab === "plan" && view.section === "ideas" },
    { label: "Saved posts", icon: "image", to: { tab: "plan", section: "posts" }, on: view.tab === "plan" && view.section === "posts" },
    { label: "Packing", icon: "backpack", to: { tab: "todo", section: "packing" }, on: view.tab === "todo" && view.section === "packing" },
    { label: "Expenses", icon: "wallet", to: { tab: "expenses" }, on: view.tab === "expenses" },
    { label: "Essentials", icon: "globe", to: { tab: "trip", section: "essentials" }, on: view.tab === "trip" && view.section === "essentials" },
  ];
  const row = "flex w-full min-h-11 items-center gap-3 border-l-2 border-transparent px-3 text-left text-base font-medium text-muted hover:bg-sunken aria-[current=page]:border-accent aria-[current=page]:bg-accent-soft aria-[current=page]:font-bold aria-[current=page]:text-ink";
  return (
    <aside aria-label="Sidebar" className="fixed top-[calc(4rem+env(safe-area-inset-top))] bottom-0 left-0 z-30 hidden w-56 flex-col overflow-y-auto border-r border-line bg-surface px-3 py-4 md:flex lg:w-64 lg:px-4">
      <button type="button" onClick={() => onGo({ tab: "trip" })} className="flex min-h-14 shrink-0 items-center gap-3 px-1 text-left hover:text-accent">
        <span className="cover-photo relative size-12 shrink-0 overflow-hidden rounded-sm bg-sunken">
          <Image src={cover} alt="" fill sizes="48px" unoptimized={cover.startsWith("http") || cover.startsWith("/api/")} className="object-cover" />
        </span>
        <span className="min-w-0">
          <span className="display-heading line-clamp-2 text-xl leading-tight wrap-anywhere">{trip.name}</span>
          <span className="mt-1 block text-sm text-muted">{formatRange(trip.startDate, trip.endDate)}</span>
        </span>
      </button>
      <nav aria-label="Main" className="my-4 border-y border-line py-3">
        {TABS.map((tab) => (
          <button key={tab.id} type="button" onClick={() => onGo({ tab: tab.id })}
            aria-current={active === tab.id && !tools.some((tool) => tool.on) ? "page" : undefined} className={row}>
            <Icon name={tab.icon} />{tab.label}
          </button>
        ))}
      </nav>
      <nav aria-label="Trip tools" className="mb-5">
        <button type="button" className={row} onClick={onFind} aria-haspopup="dialog"><Icon name="ticket" />Bookings</button>
        {tools.map((tool) => (
          <button type="button" key={tool.label} className={row} onClick={() => onGo(tool.to)} aria-current={tool.on ? "page" : undefined}>
            <Icon name={tool.icon} />{tool.label}
          </button>
        ))}
      </nav>
      <div className="mt-auto border-t border-line pt-3">
        <Link href="/?all=1" prefetch={false} className={row}><Icon name="suitcase" />All trips</Link>
        <Link href="/?new=1" prefetch={false} className={row}><Icon name="plus" />New trip</Link>
      </div>
    </aside>
  );
}

function TopBar({ onShare, onGo, onAsk }: { onShare: () => void; onGo: Navigate; onAsk: () => void }) {
  const { me } = useTrip();
  const compose = useCompose();
  return (
    <header className="fixed inset-x-0 top-0 z-40 h-[calc(3.75rem+env(safe-area-inset-top))] border-b border-line bg-surface pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:h-[calc(4rem+env(safe-area-inset-top))]">
      <div className="flex h-full items-center gap-2 px-3 md:gap-4 md:px-5">
        <div className="mr-auto md:mr-0 md:w-44 lg:w-52"><Brand /></div>
        <button type="button" onClick={onAsk} aria-label="Ask Voyroo" aria-haspopup="dialog" aria-keyshortcuts="/"
          className="mr-auto hidden min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md border border-line-strong bg-canvas px-3 text-base font-semibold hover:bg-accent-soft md:flex md:max-w-lg">
          <Icon name="message" className="size-5 text-accent" />
          Ask Voyroo
          <span className="hidden truncate font-normal text-muted xl:block">about your trip</span>
          <kbd aria-hidden="true" className="ml-auto rounded border border-line-strong px-2 font-sans text-sm">/</kbd>
        </button>
        <button type="button" onClick={() => compose({})} aria-label="Add or ask" aria-haspopup="dialog"
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md bg-accent px-2 font-bold text-on-accent min-[360px]:px-3">
          <Icon name="plus" className="size-4" /><span>Add<span className="hidden lg:inline"> or ask</span></span>
        </button>
        <button type="button" aria-label="Share trip" aria-haspopup="dialog" onClick={onShare}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-line-strong px-2 font-semibold hover:bg-sunken min-[360px]:px-3">
          <Icon name="share" className="size-4" />
          <span className="hidden min-[360px]:inline">Share<span className="hidden lg:inline"> trip</span></span>
        </button>
        <button type="button" onClick={() => onGo({ tab: "trip" })} aria-label={`Signed in as ${me}`} className="hidden size-11 shrink-0 items-center justify-center rounded-full hover:bg-sunken md:inline-flex">
          <Avatar name={me} size="sm" />
        </button>
      </div>
    </header>
  );
}
