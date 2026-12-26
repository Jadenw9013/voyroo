"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/ui/Icon";
import type { Slide } from "./presentation";
import { StoryFrame } from "./StoryFrame";
import "./slideshow.css";

function listenToHash(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

/** A fragment keeps the guide's permission checks, refresh and revocation in one place. */
export function TripSlideshow({ slides }: { slides: Slide[] }) {
  const open = useSyncExternalStore(
    listenToHash,
    () => window.location.hash === "#slideshow",
    () => false,
  );
  return (
    <>
      <a
        href="#slideshow"
        className="inline-flex min-h-12 items-center gap-2 rounded-md bg-accent px-5 text-base font-bold text-on-accent print:hidden"
      >
        <Icon name="image" /> View slideshow
      </a>
      {open && <Presentation slides={slides} />}
    </>
  );
}

export function Presentation({ slides, onDone }: { slides: Slide[]; onDone?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [copy, setCopy] = useState<"copied" | "manual" | null>(null);
  const last = slides.length - 1;
  // A live edit can shorten the presentation while someone is watching.
  const index = Math.min(position, last);
  const slide = slides[index];
  const points = slides[0].points ?? [];
  const routeIndex = slides.findIndex((s) => s.type === "route");

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.focus({ preventScroll: true });
    return () => el.close();
  }, []);

  // The next place may need a photo lookup. Keep just one ahead while presenting.
  const upcomingPhoto = slides[index + 1]?.photo;
  useEffect(() => {
    if (!upcomingPhoto || document.documentElement.hasAttribute("data-sunlight")) return;
    const upcoming = new Image();
    upcoming.fetchPriority = "low";
    upcoming.referrerPolicy = "no-referrer";
    upcoming.src = upcomingPhoto;
  }, [upcomingPhoto]);

  useEffect(() => {
    if (!playing || index === last) return;
    const timer = window.setTimeout(() => setPosition(index + 1), 7000);
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", pause);
    };
  }, [playing, index, last]);

  function goTo(next: number) {
    // The route list, map shortcut and page controls unmount on navigation.
    // Keep subsequent arrow keys inside the dialog when their target disappears.
    if (!document.activeElement?.closest(".trip-slides-navigation")) dialog.current?.focus({ preventScroll: true });
    setPlaying(false);
    setPosition(Math.max(0, Math.min(next, last)));
  }

  function dismiss(anchor: string) {
    dialog.current?.close();
    if (onDone) onDone();
    else window.location.replace(anchor);
  }

  async function copyLink() {
    setPlaying(false);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }

  return (
    <dialog
      ref={dialog}
      className="trip-slides-viewer"
      aria-label="Trip slideshow"
      onCancel={(event) => {
        event.preventDefault();
        dismiss("#guide-title");
      }}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return;
        switch (event.key) {
          case "ArrowLeft":
            goTo(index - 1);
            break;
          case "ArrowRight":
            goTo(index + 1);
            break;
          case "Home":
            goTo(0);
            break;
          case "End":
            goTo(last);
            break;
          default:
            return;
        }
        event.preventDefault();
      }}
      onTouchStart={({ touches }) => {
        touch.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
      onTouchEnd={({ changedTouches }) => {
        if (!touch.current) return;
        const dx = changedTouches[0].clientX - touch.current.x;
        const dy = changedTouches[0].clientY - touch.current.y;
        touch.current = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(index + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="trip-slides-stage">
        <div className="trip-slides-toolbar">
          <div className="flex gap-1.5" aria-hidden="true">
            {slides.map((_, step) => (
              <span key={step} className={`h-0.5 flex-1 bg-current ${step <= index ? "" : "opacity-30"}`} />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="trip-slides-brand">Voyroo</span>
            <span className="tnum mr-auto text-base font-semibold">
              {index + 1} / {slides.length}
            </span>
            {routeIndex > 0 && index !== routeIndex && (
              <button type="button" aria-label="Open trip map" className="trip-slides-control" onClick={() => goTo(routeIndex)}>
                <Icon name="map" className="size-5" />
                <span className="hidden sm:inline">Map</span>
              </button>
            )}
            {onDone ? (
              <span className="trip-preview-note text-sm font-semibold">Private preview</span>
            ) : (
              <button type="button" className="trip-slides-control" onClick={() => void copyLink()}>
                <Icon name="copy" className="size-4" />
                <span aria-live="polite">{copy === "copied" ? "Copied" : "Copy link"}</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close slideshow"
              className="trip-slides-control"
              onClick={() => dismiss("#guide-title")}
            >
              <Icon name="close" className="size-6" />
            </button>
          </div>
          {copy === "manual" && (
            <label className="block text-base font-medium">
              Select and copy this slideshow link
              <input
                readOnly
                value={window.location.href}
                className="mt-1 block w-full rounded-md bg-surface p-3 text-ink"
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
          )}
        </div>

        <div className="trip-slides-page" aria-live={playing && index < last ? "off" : "polite"} aria-atomic="true">
          <span className="sr-only">
            Slide {index + 1} of {slides.length}.{" "}
          </span>
          <StoryFrame
            key={index}
            cover={slide.type === "cover"}
            route={slide.type === "route"}
            photo={slide.photo}
            caption={slide.caption}
            title={slide.title}
            label={slide.label}
            text={slide.detail}
            date={slide.date}
            time={slide.time}
            points={slide.type === "stop" && !slide.point ? [] : points}
            active={slide.point}
            onPoint={(id) => goTo(slides.findIndex((s) => s.point?.id === id))}
          />
        </div>
        <div className="trip-slides-caption">
          <div className="trip-slides-navigation">
            <button
              type="button"
              className="trip-slides-control"
              onClick={() => {
                if (index === last) goTo(0);
                else setPlaying(!playing);
              }}
            >
              {index === last ? (
                <>
                  <Icon name="undo" className="size-4" /> Replay
                </>
              ) : playing ? (
                "Pause"
              ) : (
                "Play"
              )}
            </button>
            <button
              type="button"
              aria-label="Previous slide"
              className="trip-slides-control"
              disabled={index === 0}
              onClick={() => goTo(index - 1)}
            >
              <Icon name="back" className="size-6" />
            </button>
            <button
              type="button"
              className="trip-slides-next"
              aria-label={index === last ? (onDone ? "Done" : "View itinerary") : "Next slide"}
              onClick={() => (index === last ? dismiss("#days") : goTo(index + 1))}
            >
              {index === last ? (onDone ? "Done" : "Itinerary") : "Next"} <Icon name="chevronRight" className="size-5" />
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
