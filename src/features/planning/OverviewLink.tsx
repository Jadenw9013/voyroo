"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { OverviewReturn } from "./Overview";
import { useTrip } from "@/client/store";
import type { View } from "@/client/router";
import { budget, each, sizing } from "@/domain/budget";
import { Icon } from "@/ui/Icon";
const Overview = dynamic(() => import("./Overview").then((m) => m.Overview));

// Only an opaque marker goes in browser history. Comparison choices and open
// rows stay in this tab's memory and disappear on reload or an account change.
let pending: { tripId: string; key: string; state: OverviewReturn } | undefined;

function resumeFor(tripId: string) {
  if (typeof window === "undefined" || pending?.tripId !== tripId) return;
  if (history.state?.voyrooOverview === pending.key) return pending;
}

export function OverviewLink({ go }: { go: (v: View) => void }) {
  const { trip } = useTrip();
  const [resume, setResume] = useState(() => resumeFor(trip.id));
  const [open, setOpen] = useState(!!resume);
  useEffect(() => {
    if (resume && pending === resume) pending = undefined;
  }, [resume]);

  function leave(view: View, state: OverviewReturn) {
    const key = crypto.randomUUID();
    history.replaceState({ ...history.state, voyrooOverview: key }, "");
    pending = { tripId: trip.id, key, state };
    go(view);
  }
  function close() {
    setResume(undefined);
    setOpen(false);
  }
  const count = sizing(trip),
    totals = budget(trip, count).filter((t) => t.high > 0);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mt-3 flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 rounded-md bg-accent-soft px-4 py-3 text-left text-ink hover:underline"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
          <strong>Trip overview</strong>
          <span className="wrap-anywhere">
            {totals.length
              ? "Estimated per person · " + totals.map((t) => each(t, count) + " " + t.currency).join(" + ")
              : "Rooms, budget & readiness"}
          </span>
        </span>
        <Icon name="chevronRight" className="size-4" />
      </button>
      {open && <Overview leave={leave} close={close} resume={resume?.state} />}
    </>
  );
}
