"use client";

import { useSyncExternalStore } from "react";

const readMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

function subscribeClock(cb: () => void) {
  // Each subscriber must see the rollover, including when a sleeping tab wakes.
  const id = setInterval(cb, 15_000);
  document.addEventListener("visibilitychange", cb);
  return () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", cb);
  };
}

/** Now, rounded to the minute. The server's time while hydrating, so the first render matches. */
export function useClock(serverNow: number): number {
  return useSyncExternalStore(subscribeClock, readMinute, () => serverNow);
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** False when the browser knows it's offline. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}
