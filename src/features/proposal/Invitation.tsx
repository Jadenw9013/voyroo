"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Proposal } from "@/domain/pitch";
import { proposalCover, proposalPhoto } from "@/domain/proposalMedia";
import { cityPoint, routePoints } from "@/domain/storyGeography";
import { StoryFrame, Credits } from "@/features/share/StoryFrame";
import { range } from "@/domain/budget";
import { addDays, dayRange, daysBetween, formatDay, formatTime, tripDates } from "@/domain/time";
import type { FeedbackContext } from "@/domain/proposal";
import { Brand, LogoMark } from "@/ui/Brand";
import { btn } from "@/ui/kit";
import { Icon } from "@/ui/Icon";
import { commitment, deadlineText, priceText, storyboard } from "./story";
import "./invitation.css";

type Respond = (context?: FeedbackContext) => void;
function Cover({ p }: { p: Proposal }) {
  const [failed, setFailed] = useState("");
  const choice = proposalCover(p);
  return (
    <div className="invite-photo">
      {choice?.src.startsWith("/places/") && failed !== choice.src && <Credits />}
      {choice?.src && failed !== choice.src ? (
        <Image
          src={choice.src}
          alt={choice.label}
          width={1360}
          height={760}
          unoptimized
          loading="eager"
          onError={() => setFailed(choice.src)}
          style={{ objectPosition: "center " + p.focus + "%" }}
        />
      ) : (
        <div className="invite-fallback">
          <LogoMark />
          <span>
            {p.route.join(" → ") || p.title}
            <small className="block text-base">{tripDates(p)}</small>
          </span>
        </div>
      )}
    </div>
  );
}
function Story({
  p,
  index,
  setIndex,
  onClose,
  action,
  respond,
  inline,
}: {
  p: Proposal;
  index: number;
  setIndex: (n: number) => void;
  onClose: (day?: string) => void;
  action: string;
  respond?: Respond;
  inline: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<[number, number] | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const slides = storyboard(p);
  const last = slides.length - 1,
    at = Math.min(index, last);
  const frame = slides[at];
  const photo = frame.cover ? proposalCover(p) : frame.stop ? proposalPhoto(p, frame.stop) : undefined;
  const active = frame.stop ? (cityPoint(photo?.label ?? "") ?? cityPoint(frame.stop.city ?? "")) : undefined;
  const points = routePoints([
    ...p.route,
    ...slides.flatMap((s) => (s.stop ? [proposalPhoto(p, s.stop)?.label || s.stop.city || ""] : [])),
  ]);
  if (active && !points.some((pt) => pt.id === active.id)) points.push(active);
  const estimate = frame.estimate;
  const move = (n: number) => {
    if (n >= last || document.activeElement?.closest(".story-body")) stage.current?.focus({ preventScroll: true });
    setPlaying(false);
    setIndex(Math.max(0, Math.min(n, last)));
  };
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!playing || at >= last) return;
    const timer = window.setTimeout(() => setIndex(at + 1), 7000);
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", pause);
    };
  }, [at, last, playing, setIndex]);
  const body = (
    <div
      ref={stage}
      className="story-page"
      data-final={at === last ? "yes" : "no"}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
          return;
        }
        const position = ({ ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last } as Record<string, number>)[e.key];
        if (position !== undefined) {
          e.preventDefault();
          move(position);
        }
      }}
      onTouchStart={(e) => {
        start.current = [e.touches[0].clientX, e.touches[0].clientY];
      }}
      onTouchEnd={(e) => {
        if (!start.current) return;
        const dx = e.changedTouches[0].clientX - start.current[0],
          dy = e.changedTouches[0].clientY - start.current[1];
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) move(at + (dx < 0 ? 1 : -1));
        start.current = null;
      }}
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-2">
        <span className="font-semibold tabular-nums">
          {at + 1} / {slides.length}
        </span>
        <progress aria-label="Slideshow progress" value={at + 1} max={slides.length} className="h-1 w-1/2 accent-accent" />
        <button type="button" aria-label="Close highlights" className={btn.quiet} onClick={() => onClose()}>
          <Icon name="close" />
        </button>
      </div>
      <div className="story-body" key={at} aria-live="polite" aria-atomic="true">
        <StoryFrame
          title={frame.title}
          label={frame.label}
          text={frame.text}
          points={frame.calendar || (frame.stop && !active) ? [] : points}
          date={frame.stop ? frame.stop.date : frame.days?.[0] || p.startDate}
          through={frame.days ? undefined : p.endDate}
          cover={frame.cover}
          route={frame.route}
          photo={photo?.src}
          caption={photo?.label}
          focus={frame.cover ? p.focus : 50}
          active={active}
          illustration={
            estimate && estimate.lines.length ? (
              <div className="story-costs">
                <h3>Estimated costs</h3>
                {estimate.lines.map((line) => (
                  <div key={line.id}>
                    <span>
                      {line.title}
                      {line.optional ? " · Optional" : ""}
                      {line.minPeople ? " · Minimum " + line.minPeople : ""}
                    </span>
                    <strong>
                      {line.low !== undefined && line.high !== undefined
                        ? range(line.low, line.high, line.currency) +
                          " " +
                          line.currency +
                          " " +
                          (line.groupRate ? "total" : "each")
                        : "Price needed"}
                    </strong>
                  </div>
                ))}
              </div>
            ) : undefined
          }
        >
          <div className="flex flex-wrap gap-x-2">
            {frame.days?.map((day) => (
              <button type="button" key={day} onClick={() => onClose(day)} className="folio-toggle">
                {formatDay(day)}
                <Icon name="chevronRight" className="size-4" />
              </button>
            ))}
          </div>
          {at === last && (
            <div className="mt-5 flex flex-col gap-2">
              {respond ? (
                <button type="button" className={btn.primary} onClick={() => respond()}>
                  {action}
                </button>
              ) : (
                <p>{action}</p>
              )}
              <button type="button" className={btn.secondary} onClick={() => onClose(p.startDate)}>
                View itinerary
              </button>
            </div>
          )}
        </StoryFrame>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 border-t border-line p-3">
        <button type="button" className={btn.quiet} aria-label="Previous slide" disabled={at === 0} onClick={() => move(at - 1)}>
          <Icon name="back" />
          Back
        </button>
        <button type="button" className={btn.quiet} onClick={() => (at === last ? move(0) : setPlaying(!playing))}>
          {at === last ? "Replay" : playing ? "Pause" : "Play"}
        </button>
        {at !== last && (
          <button type="button" className={btn.primary} aria-label="Next slide" onClick={() => move(at + 1)}>
            Next
            <Icon name="chevronRight" />
          </button>
        )}
      </div>
    </div>
  );
  return inline ? (
    body
  ) : (
    <dialog
      ref={dialog}
      aria-label="Trip highlights"
      className="story-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {body}
    </dialog>
  );
}

export function Invitation({
  p,
  respond,
  action = "Respond",
  notice,
  preview = false,
  replying = false,
}: {
  p: Proposal;
  respond?: Respond;
  action?: string;
  notice?: ReactNode;
  preview?: boolean;
  replying?: boolean;
}) {
  const [slide, setSlide] = useState<number | null>(null);
  const play = useRef<HTMLButtonElement>(null);
  const days = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const focusDay = (day?: string) => {
    setSlide(null);
    requestAnimationFrame(() => {
      const el = day ? days.current?.querySelector<HTMLElement>('[data-day="' + day + '"]') || days.current : play.current;
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: day ? "start" : "nearest" });
    });
  };
  const ask = (context: FeedbackContext) =>
    respond &&
    p.questions.includes("note") && (
      <button
        type="button"
        className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent underline underline-offset-4 print:hidden"
        onClick={() => respond(context)}
      >
        Ask privately
      </button>
    );
  const schedule = new Map<string, Proposal["stops"]>();
  for (const s of p.stops) {
    const day = s.date || "Ideas";
    if (!schedule.has(day)) schedule.set(day, []);
    schedule.get(day)!.push(s);
  }
  const calendar = daysBetween(p.startDate, p.endDate) <= 366 ? dayRange(p.startDate, p.endDate) : [p.startDate, p.endDate];
  const dates = [...new Set([...calendar, ...schedule.keys()])].sort();
  const story = slide !== null && !replying && (
    <Story
      p={p}
      index={slide}
      setIndex={setSlide}
      onClose={focusDay}
      respond={respond}
      action={preview ? "Respond · Preview only" : action}
      inline={preview}
    />
  );
  return (
    <div className="invitation" ref={frame}>
      {story}
      <div className={preview && slide !== null ? "hidden print:block" : ""}>
        <header className="flex flex-wrap items-center justify-between gap-2 py-3">
          <Brand linked={false} />
          <span className="text-sm font-semibold tracking-wide">Trip invitation</span>
        </header>
        <div className="invite-intro">
          <Cover p={p} />
          <div className="invite-details">
            <p className="font-semibold text-accent">{tripDates(p)}</p>
            <h1 className="display-heading my-2 text-balance">{p.title}</h1>
            <p className="text-lg font-semibold">{commitment(p)}</p>
            {p.route.length > 0 && <p className="mt-1 text-lg">{p.route.join(" → ")}</p>}
            {p.budget?.map((b) => (
              <div key={b.currency} className="mt-4 border-t border-line pt-3">
                <strong className="text-xl tabular-nums">{priceText(b)}</strong>
                <p>Estimate for {b.basis} · Before optional activities</p>
              </div>
            ))}
            {p.summary && <p className="mt-4 text-lg">{p.summary}</p>}
            {p.caveat && <p className="mt-3 border-l-2 border-todo pl-3 text-todo">{p.caveat}</p>}
            {p.deadline && <p className="mt-4 font-semibold">{deadlineText(p)}</p>}
            <div className="mt-4 flex flex-wrap gap-2 print:hidden">
              <button type="button" className={btn.secondary + " grow"} onClick={() => focusDay(p.startDate)}>
                View itinerary
              </button>
              <button
                type="button"
                ref={play}
                className={btn.quiet + " grow"}
                onClick={() => {
                  setSlide(0);
                  if (preview) frame.current?.scrollIntoView({ block: "start" });
                }}
              >
                Play highlights
              </button>
            </div>
          </div>
        </div>
        <div className="print:hidden">{notice}</div>
        {!!p.budget?.length && (
          <section aria-label="Estimated costs" className="mt-6 border-t border-line pt-5">
            <h2 className="display-heading text-3xl">What’s included</h2>
            {p.budget.map((b) => (
              <div key={b.currency} className="my-3">
                <p>
                  {b.currency} per person{b.lines.some((l) => l.groupRate) ? " unless marked as a group total" : ""} ·{" "}
                  {b.checkedOn ? "Checked " + b.checkedOn : "Prices need reconfirming"}
                </p>
                {b.lines.map((line) => (
                  <div className="invite-cost" key={line.id}>
                    <div className="grow">
                      <strong>{line.title}</strong>
                      {line.optional && <span> · Optional</span>}
                      {line.minPeople && <span> · Minimum {line.minPeople}</span>}
                    </div>
                    <span className="tabular-nums">
                      {line.low !== undefined && line.high !== undefined
                        ? range(line.low, line.high, line.currency)
                        : "Price needed"}
                      {line.groupRate ? " group total" : line.optional && line.groupRate === false ? " each" : ""}
                    </span>
                    {ask({ kind: "cost", id: line.id })}
                  </div>
                ))}
                {b.note && <p className="mt-2 text-muted">{b.note}</p>}
              </div>
            ))}
          </section>
        )}
        <section className="mt-8" ref={days} tabIndex={-1}>
          <h2 className="display-heading text-3xl">Day by day</h2>
          <p className="mt-1 text-muted">Times are local to each stop.</p>
          {dates.map((day) => {
            const rows = (schedule.get(day) ?? []).slice().sort((a, b) => (a.time || "zz").localeCompare(b.time || "zz"));
            const ideas = day === "Ideas";
            return (
              <section key={day} className="mt-6 border-t border-line pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="display-heading scroll-mt-4 text-2xl" tabIndex={-1} data-day={day}>
                    {ideas ? day : formatDay(day)}
                  </h3>
                  {!ideas && ask({ kind: "day", id: day })}
                </div>
                {!rows.length && <p className="my-4 text-muted">No scheduled stops.</p>}
                {rows.map((s) => (
                  <div key={s.id} className="invite-row">
                    <span className="tabular-nums text-muted">{s.time ? formatTime(s.time) : "Time open"}</span>
                    <div>
                      <strong>{s.title}</strong>
                      {s.optional && <span className="ml-2 text-maybe">Optional</span>}
                      {s.city && <p>{s.city}</p>}
                      {s.endDate && (s.endTime || s.endDate !== s.date) && (
                        <p className="text-muted">
                          Until {s.endDate !== s.date ? formatDay(s.endDate) : ""} {s.endTime && formatTime(s.endTime)}
                          {s.endDate === addDays(day === "Ideas" ? p.startDate : day, 1) ? " · Next day" : ""}
                        </p>
                      )}
                      {ask({ kind: "item", id: s.id })}
                    </div>
                  </div>
                ))}
              </section>
            );
          })}
        </section>
        <button type="button" className={btn.secondary + " my-5 print:hidden"} onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>
      {(!preview || slide === null) && (
        <div className="invite-reply print:hidden">
          {respond ? (
            <button type="button" className={btn.primary + " min-h-12 w-full"} onClick={() => respond()}>
              {action}
            </button>
          ) : (
            <p className="text-center font-semibold">{preview ? "Respond · Preview only" : action}</p>
          )}
        </div>
      )}
    </div>
  );
}
