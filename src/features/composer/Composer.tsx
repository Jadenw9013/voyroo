"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { tripDays } from "@/domain/derive";
import { newId } from "@/domain/ids";
import { classifyLink, postInfo } from "@/domain/links";
import type { Op } from "@/domain/ops";
import { parseLine, type Draft, type ExpenseDraft } from "@/domain/parse";
import { isZone, wallTimeIssue, addDays, formatDay, formatTime } from "@/domain/time";
import { ClockCheck, ZoneField } from "../item/LocalClock";
import type { Item, ItemKind, Link, When } from "@/domain/types";
import { useClock } from "@/client/hooks";
import { useTrip } from "@/client/store";
import { KindChip } from "@/ui/badges";
import { Icon, LINK_ICON, type IconName } from "@/ui/Icon";
import { btn, field } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { BookingImport } from "../bookings/BookingImport";
import { Assistant } from "../assistant/Assistant";
import { ExpenseForm } from "../expenses/ExpenseForm";
import { unfurl, type Preview } from "../links/unfurl";
import { InstagramThumb, postThumbSrc } from "../posts/Posts";
import { PackPreview } from "../todo/Packing";
import { ImportProgress, ImportProvider, MAX_SCREENSHOTS, ReceiptsToggle, ScreenshotButton, useImport } from "./ScreenshotImport";

/*
 * The one box. Type a plan and it's added; paste a link and it's saved; ask
 * a question and the assistant answers. Opened from the + button, from
 * "Add" on a day, and from "Ask about this" on an item.
 */

export interface ComposeRequest {
  text?: string;
  /** The day it's for, when opened from a day. */
  day?: string | null;
  /** The item it's about, when opened from an item. */
  itemId?: string | null;
  /** Go straight to the assistant with `text`. */
  ask?: boolean;
  kind?: ItemKind;
}

const Ctx = createContext<{ compose: (r?: ComposeRequest) => void } | null>(null);

export function useCompose() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCompose outside ComposerProvider");
  return v.compose;
}

export function ComposerProvider({ children, serverNow }: { children: ReactNode; serverNow: number }) {
  const [req, setReq] = useState<ComposeRequest | null>(null);
  const [session, setSession] = useState(0);
  const asking = !!(req?.ask || req?.itemId);
  const compose = useCallback((r: ComposeRequest = {}) => {
    setReq(r);
    setSession((s) => s + 1);
  }, []);
  return (
    <Ctx.Provider value={{ compose }}>
      {/* Screenshot reading lives out here, so it carries on when the sheet is closed. */}
      <ImportProvider>
        {children}
        <Sheet
          open={!!req}
          onClose={() => setReq(null)}
          title={asking ? "Ask Voyroo" : "Add or ask"}
          wide
          conversation={asking}
          headerAction={asking && <button type="reset" form="assistant-composer" aria-label="New conversation" className="min-h-11 rounded-md px-2 text-sm font-semibold text-muted hover:bg-sunken hover:text-ink">New <span className="min-[390px]:hidden">chat</span><span className="hidden min-[390px]:inline">conversation</span></button>}
        >
          {req && (asking
            ? <Assistant key={session} first={req.text ?? ""} itemId={req.itemId ?? null} day={req.day ?? null} />
            : <ComposerBody key={session} req={req} serverNow={serverNow} onAsk={(text) => setReq({ ...req, ask: true, text })} onDone={() => setReq(null)} />
          )}
        </Sheet>
      </ImportProvider>
    </Ctx.Provider>
  );
}

const KIND_WORD: Record<ItemKind, string> = { stay: "Place to stay", flight: "Flight", transport: "Getting around", activity: "Activity", food: "Food and drink", other: "Other" };

function ComposerBody({ req, serverNow, onAsk, onDone }: { req: ComposeRequest; serverNow: number; onAsk: (text: string) => void; onDone: () => void }) {
  const { trip, notify, me } = useTrip();
  const { start } = useImport();
  const nowMs = useClock(serverNow);
  const [text, setText] = useState(req.text ?? "");
  const [manual, setManual] = useState(!!req.kind);
  const [dragging, setDragging] = useState(false);
  const takeScreenshots = (files: File[]) => {
    const left = start(files);
    if (left > 0) notify(`Reading the first ${MAX_SCREENSHOTS}. Add the other ${left} after.`);
  };
  const parsed = useMemo(() => parseLine(text, { trip, nowMs, day: req.day, me }), [text, trip, nowMs, req.day, me]);

  if (manual) return (
    <div className="flex flex-col gap-3 pt-1">
      <button type="button" onClick={() => setManual(false)} className={`${btn.quiet} self-start`}>Use quick add instead</button>
      <ItemPreview draft={parsed.type === "item" ? parsed.draft : { title: text.trim(), kind: req.kind ?? "activity", ...(req.day ? { start: { date: req.day } } : {}), dayFrom: req.day ? "selected" : null, guessedTime: false, outsideTrip: false }} kindHint={req.kind} onDone={onDone} onAsk={() => onAsk(text.trim())} />
    </div>
  );

  return (
    <div
      className={`flex flex-col gap-4 rounded-2xl pt-1 ${dragging ? "outline-2 outline-offset-4 outline-accent outline-dashed" : ""}`}
      onDragOver={(e) => {
        if (![...e.dataTransfer.items].some((i) => i.kind === "file")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        const files = [...e.dataTransfer.files];
        if (!files.length) return;
        e.preventDefault();
        setDragging(false);
        takeScreenshots(files);
      }}
    >
      <ImportProgress />
      <textarea
        data-autofocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          // Pasted screenshots are read as bookings; pasted text stays text.
          const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
          if (!files.length) return;
          e.preventDefault();
          takeScreenshots(files);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (parsed.type === "ask") onAsk(text.trim());
            else (document.getElementById("composer-primary") as HTMLButtonElement | null)?.click();
          }
        }}
        rows={2}
        maxLength={4000}
        enterKeyHint="go"
        placeholder={req.day ? `Add to ${formatDay(req.day)}, paste a link, or ask anything` : "Dinner thu 7pm at Sabe Rico, a TikTok link, or a question"}
        aria-label="Add or ask"
        className={`${field} resize-none text-lg`}
      />
      {(parsed.type === "empty" || parsed.type === "ask") && (
        <div className="flex flex-wrap gap-2">
          {parsed.type === "empty" && (
            <button type="button" onClick={() => onAsk("")} className={btn.primary}><Icon name="message" className="size-4" />Ask Voyroo</button>
          )}
          <button type="button" onClick={() => setManual(true)} className={btn.secondary}>Add details manually</button>
        </div>
      )}
      {parsed.type === "empty" && (
        <div className="flex flex-col gap-2 border-y border-line py-4">
          <div className="flex flex-wrap gap-2">
            <ScreenshotButton />
            <BookingImport />
          </div>
          <p className="text-sm text-muted">Import dates, addresses and confirmation numbers from up to {MAX_SCREENSHOTS} booking screenshots.</p>
          <ReceiptsToggle />
        </div>
      )}
      {parsed.type === "empty" && <Hints day={req.day ?? null} onPick={setText} onAsk={onAsk} />}
      {parsed.type === "ask" && (
        <div className="flex flex-col gap-2">
          <button id="composer-primary" type="button" onClick={() => onAsk(text.trim())} className={`${btn.primary} self-start`}>
            <Icon name="message" />
            Ask the assistant
          </button>
          <p className="text-sm text-muted">It can find places, check hours, plan a day, or add things for you.</p>
        </div>
      )}
      {parsed.type === "item" && <ItemPreview draft={parsed.draft} kindHint={req.kind} onDone={onDone} onAsk={() => onAsk(text.trim())} />}
      {parsed.type === "expense" && <ExpensePreview draft={parsed.draft} onDone={onDone} onAsk={() => onAsk(text.trim())} />}
      {parsed.type === "pack" && <PackPreview draft={parsed.pack} onDone={onDone} onPlan={() => setManual(true)} />}
      {parsed.type === "links" && <LinkSaver urls={parsed.urls} rest={parsed.rest} itemId={req.itemId ?? null} day={req.day ?? null} onDone={onDone} />}
    </div>
  );
}

function Hints({ day, onPick, onAsk }: { day: string | null; onPick: (t: string) => void; onAsk: (t: string) => void }) {
  const { trip } = useTrip();
  const asks = [
    day ? `Plan ${formatDay(day)} around what's booked` : "What's still left to sort out?",
    `Where should we eat near our place in ${trip.destination}?`,
    "What should we pack?",
  ];
  // Each kind of line names what it becomes, so the + is also the way in to expenses and packing.
  const examples: { what: string; icon: IconName; line: string; fill: string }[] = [
    { what: "A plan", icon: "today", line: "Sunrise hike sat 5am", fill: "Sunrise hike sat 5am" },
    { what: "An expense", icon: "receipt", line: `Taxi 80 ${trip.currency} split all`, fill: `Taxi 80 ${trip.currency} split all` },
    { what: "Packing", icon: "backpack", line: "bring speaker - Ben", fill: "bring speaker - " },
  ];
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="composer-examples" className="flex flex-col gap-1">
        <h3 id="composer-examples" className="text-sm font-semibold text-muted">
          Type a line, or paste a link from TikTok, Instagram or a booking site
        </h3>
        <ul className="flex flex-col">
          {examples.map((e) => (
            <li key={e.what}>
              <button type="button" onClick={() => onPick(e.fill)} className="-mx-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left text-base hover:bg-sunken">
                <Icon name={e.icon} className="size-5 shrink-0 text-muted" />
                <span className="w-24 shrink-0 font-semibold">{e.what}</span>
                <span className="min-w-0 text-accent">“{e.line}”</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="composer-asks" className="flex flex-col gap-1">
        <h3 id="composer-asks" className="text-sm font-semibold text-muted">
          Or ask the assistant
        </h3>
        <ul className="flex flex-col gap-2">
          {asks.map((a) => (
            <li key={a}>
              <button type="button" onClick={() => onAsk(a)} className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-line px-3 text-left text-base hover:bg-sunken">
                <Icon name="message" className="size-4 shrink-0 text-muted" />
                {a}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ItemPreview({ draft, kindHint, onDone, onAsk }: { draft: Draft; kindHint?: ItemKind; onDone: () => void; onAsk: () => void }) {
  const { trip, apply } = useTrip();
  const [kindEdit, setKind] = useState<ItemKind>();
  const kind = kindEdit ?? kindHint ?? draft.kind;
  const [booking, setBooking] = useState<"none" | "todo" | "booked">("none");
  const [bookingSource, setBookingSource] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [titleEdit, setTitle] = useState<string>();
  const [dayEdit, setDay] = useState<string>();
  const [timeEdit, setTime] = useState<string>();
  const [endDayEdit, setEndDay] = useState<string>();
  const [endTimeEdit, setEndTime] = useState<string>();
  const [departZone, setDepartZone] = useState<string>();
  const [arriveZone, setArriveZone] = useState<string>();
  const [firstFold, setFirstFold] = useState<When["fold"]>();
  const [lastFold, setLastFold] = useState<When["fold"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title = titleEdit ?? draft.title;
  const day = dayEdit ?? draft.start?.date ?? "";
  const time = timeEdit ?? draft.start?.time ?? "";
  const endDay = endDayEdit ?? draft.end?.date ?? (kind === "stay" && day ? addDays(day, 1) : "");
  const endTime = endTimeEdit ?? draft.end?.time ?? "";
  const travel = kind === "flight" || kind === "transport";
  const startZone = travel ? departZone ?? draft.start?.tz ?? trip.tz : draft.start?.tz;
  const endZone = travel ? arriveZone ?? draft.end?.tz ?? trip.tz : draft.end?.tz;
  const start: When | null = day ? { date: day, ...(time ? { time } : {}), ...(startZone ? { tz: startZone } : {}), ...(time && firstFold ? { fold: firstFold } : {}) } : null;
  const end: When | null = start && endDay ? { date: endDay, ...(endTime ? { time: endTime } : {}), ...(endZone ? { tz: endZone } : {}), ...(endTime && lastFold ? { fold: lastFold } : {}) } : null;
  const badZone = travel && start && (!isZone(startZone ?? "") || (end && !isZone(endZone ?? "")));
  const outsideTrip = !!day && (day < trip.startDate || day > trip.endDate || (!!endDay && endDay > trip.endDate));
  const canAdd = !!title.trim() && !busy && !badZone && !wallTimeIssue(start, trip.tz) && !wallTimeIssue(end, trip.tz);

  async function add() {
    if (!canAdd) return;
    setBusy(true);
    const item: Item = {
      id: newId("i"),
      kind,
      title: title.trim(),
      ...(start ? { start } : {}),
      ...(end ? { end } : {}),
      ...(draft.placeName ? { place: { name: draft.placeName } } : {}),
      ...(booking !== "none" ? { booking: { state: booking, ...(bookingSource.trim() ? { source: bookingSource.trim() } : {}), ...(booking === "booked" && confirmation.trim() ? { confirmation: confirmation.trim() } : {}) } } : {}),
    };
    const ops: Op[] = [{ op: "item.add", item }];
    const effectiveEnd = endDay || day;
    if (effectiveEnd && effectiveEnd > trip.endDate) {
      ops.push({ op: "trip.update", set: { endDate: effectiveEnd } });
    }
    if (day && day < trip.startDate) {
      ops.push({ op: "trip.update", set: { startDate: day } });
    }
    const r = await apply(ops);
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.error);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-canvas p-4">
      <div className="flex items-start gap-3">
        <KindChip kind={kind} />
        <div className="min-w-0 flex-1">
          <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What are you planning?" className={field} />
          </label>
          <p className="text-base text-muted">
            {start ? formatDay(start.date) : "No day yet: saved to ideas"}
            {start && "time" in start && start.time ? `, ${formatTime(start.time)}` : ""}
            {draft.guessedTime && timeEdit === undefined && <span> (guessed; change the time below)</span>}
            {draft.placeName && <span>. At {draft.placeName}</span>}
          </p>
          {outsideTrip && <p className="mt-1 text-sm font-semibold text-accent">Adding this will automatically extend your trip dates to include this day.</p>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as ItemKind)} className={`${field} w-auto min-w-0 flex-1`}>
          {(Object.keys(KIND_WORD) as ItemKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_WORD[k]}
            </option>
          ))}
        </select>
        <select aria-label="Day" value={day} onChange={(e) => setDay(e.target.value)} className={`${field} w-auto min-w-0 flex-1`}>
          <option value="">No day (idea)</option>
          {tripDays(trip).map((d) => (
            <option key={d} value={d}>
              {formatDay(d)}
            </option>
          ))}
          {draft.start && !tripDays(trip).includes(draft.start.date) && <option value={draft.start.date}>{formatDay(draft.start.date)}</option>}
        </select>
      </div>

      {start && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
            {kind === "stay" ? "Check-in time" : "Start time"}
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
            {kind === "stay" ? "Check-out date" : "End date"}
            <input type="date" value={endDay} min={travel ? undefined : day} onChange={(e) => setEndDay(e.target.value)} className={field} />
          </label>
          {endDay && <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
            {kind === "stay" ? "Check-out time" : "End time"}
            <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={field} />
          </label>}
        </div>
      )}
      {travel && start && <details>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">Local time zones · {startZone}{end && endZone !== startZone && ` → ${endZone}`}</summary>
        <ZoneField title="Departure zone" value={startZone ?? ""} change={setDepartZone} common={[trip.tz, trip.homeTz]} />
        {end && <ZoneField title="Arrival zone" value={endZone ?? ""} change={setArriveZone} common={[trip.tz, trip.homeTz]} />}
      </details>}
      {badZone && <p role="alert" className="text-danger">Choose a valid local time zone.</p>}
      <ClockCheck title="Start" when={start} tz={trip.tz} onPick={setFirstFold} />
      <ClockCheck title="End" when={end} tz={trip.tz} onPick={setLastFold} />
      <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
        Reservation
        <select aria-label="Reservation" value={booking} onChange={(e) => setBooking(e.target.value as typeof booking)} className={field}>
          <option value="none">No reservation needed</option>
          <option value="todo">Needs booking</option>
          <option value="booked">Already booked</option>
        </select>
      </label>
      {booking !== "none" && <label className="flex flex-col gap-1 text-sm font-semibold text-muted">Booking source<input value={bookingSource} onChange={(e) => setBookingSource(e.target.value)} maxLength={200} placeholder="Expedia.com, Airbnb, direct" className={field} /></label>}
      {booking === "booked" && <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
        Confirmation number (optional)
        <input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} maxLength={100} className={field} />
      </label>}

      {error && <p role="alert" className="text-base font-semibold text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button id="composer-primary" type="button" onClick={add} disabled={!canAdd} className={btn.primary}>
          <Icon name="plus" />
          Add
        </button>
        <button type="button" onClick={onAsk} className={btn.quiet}>
          <Icon name="message" />
          Ask instead
        </button>
      </div>
    </div>
  );
}

/** "dinner 420 GTQ paid by Ana split all": the expense as read, ready to log or adjust. */
function ExpensePreview({ draft, onDone, onAsk }: { draft: ExpenseDraft; onDone: () => void; onAsk: () => void }) {
  const [yen, chooseYen] = useState("");
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-canvas p-4">
      <p className="flex items-center gap-2 text-base font-semibold">
        <Icon name="receipt" className="size-5 text-accent" />
        An expense, split {draft.among.length === 1 ? `for ${draft.among[0]}` : `${draft.among.length} ways`}
      </p>
      {draft.unknown.length > 0 && (
        <p className="text-sm font-semibold text-todo">
          {draft.unknown.join(", ")} {draft.unknown.length === 1 ? "isn't" : "aren't"} in the group, so they&apos;re left out. Invite them from Trip, or pick someone below.
        </p>
      )}
      {draft.ambiguousYen && <label className="flex flex-col gap-2 font-semibold">
        Which currency did you pay in?
        <select className={field} value={yen} onChange={(event) => chooseYen(event.target.value)}>
          <option value="">Choose a currency for ¥</option>
          <option value="CNY">CNY · Chinese yuan</option>
          <option value="JPY">JPY · Japanese yen</option>
        </select>
      </label>}
      {(!draft.ambiguousYen || yen) && <ExpenseForm start={draft.ambiguousYen ? { ...draft, currency: yen } : draft} onDone={onDone} primaryId="composer-primary" autoFocus={false} />}
      <button type="button" onClick={onAsk} className={`${btn.quiet} self-start`}>
        <Icon name="message" />
        Ask instead
      </button>
    </div>
  );
}

/** Pasted links: preview them, then save onto an item or as new ideas. */
function LinkSaver({ urls, rest, itemId, day, onDone }: { urls: string[]; rest: string; itemId: string | null; day: string | null; onDone: () => void }) {
  const { trip, apply, me } = useTrip();
  const [target, setTarget] = useState<string>(itemId ?? "new");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Previews load as soon as a link is pasted, so the picture shows before anything is saved.
  const [metas, setMetas] = useState<Record<string, Preview | null>>({});
  const key = urls.join(" ");
  useEffect(() => {
    let live = true;
    void Promise.all(urls.map(async (u) => [u, await unfurl(trip.id, u)] as const)).then((r) => live && setMetas(Object.fromEntries(r)));
    return () => {
      live = false;
    };
    // The list of links is the key; re-run only when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, trip.id]);
  const loading = urls.some((u) => !(u in metas));
  const dated = trip.items.filter((i) => i.start).sort((a, b) => a.start!.date.localeCompare(b.start!.date));
  const undated = trip.items.filter((i) => !i.start);

  async function save() {
    setBusy(true);
    setError(null);
    // A link whose preview never came is still worth saving.
    const links: Link[] = urls.map((url) => {
      const m = metas[url];
      const c = classifyLink(url);
      return {
        id: newId("l"),
        url: m?.url ?? url,
        kind: m?.kind ?? c.kind,
        site: m?.site ?? c.site,
        ...(m?.title ? { title: m.title.slice(0, 300) } : {}),
        ...(m?.image ? { image: m.image } : {}),
        addedBy: me,
        addedAt: Date.now(),
      };
    });
    let ops: Op[];
    if (target === "new") {
      const placeName = Object.values(metas).find((m) => m?.placeName)?.placeName;
      const title = (rest || placeName || links[0].title || `Saved from ${links[0].site}`).slice(0, 200);
      const maps = links.find((l) => l.kind === "maps");
      const item: Item = {
        id: newId("i"),
        kind: "activity",
        title,
        ...(day ? { start: { date: day } } : {}),
        ...(maps ? { place: { name: placeName ?? title, mapsUrl: maps.url } } : {}),
        links,
      };
      ops = [{ op: "item.add", item }];
    } else {
      ops = links.map((link) => ({ op: "link.add" as const, itemId: target, link }));
      const maps = links.find((l) => l.kind === "maps");
      const item = trip.items.find((i) => i.id === target);
      if (maps && item && !item.place?.mapsUrl) ops.push({ op: "item.update", id: target, set: { place: { mapsUrl: maps.url } } });
      if (rest && item) ops.push({ op: "item.update", id: target, set: { notes: [item.notes, rest].filter(Boolean).join("\n").slice(0, 5000) } });
    }
    const r = await apply(ops, { message: target === "new" ? "Saved as a new idea" : `Saved to ${trip.items.find((i) => i.id === target)?.title}` });
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.error);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-canvas p-4">
      <ul className="flex flex-col gap-3">
        {urls.map((u) => (
          <LinkPreview key={u} url={u} meta={metas[u]} loading={!(u in metas)} />
        ))}
      </ul>
      <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
        Save to
        <select value={target} onChange={(e) => setTarget(e.target.value)} className={field}>
          <option value="new">A new idea{rest ? `: ${rest.slice(0, 40)}` : ""}</option>
          {dated.length > 0 && (
            <optgroup label="On the plan">
              {dated.map((i) => (
                <option key={i.id} value={i.id}>
                  {formatDay(i.start!.date)}: {i.title}
                </option>
              ))}
            </optgroup>
          )}
          {undated.length > 0 && (
            <optgroup label="Ideas">
              {undated.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {error && <p className="text-base font-semibold text-danger">{error}</p>}
      <button id="composer-primary" type="button" onClick={save} disabled={busy || loading} className={`${btn.primary} self-start`}>
        <Icon name="link" />
        {busy ? "Saving…" : loading ? "Getting the preview…" : urls.length > 1 ? `Save ${urls.length} links` : "Save link"}
      </button>
    </div>
  );
}

/** A pasted link as it will look once saved: a post's picture and caption, or a page's image and title. */
function LinkPreview({ url, meta, loading }: { url: string; meta: Preview | null | undefined; loading: boolean }) {
  const { trip } = useTrip();
  const c = classifyLink(meta?.url ?? url);
  const post = postInfo(meta?.url ?? url);
  const title = meta?.title ?? meta?.placeName;
  return (
    <li className="flex items-start gap-3">
      <span className={`relative shrink-0 overflow-hidden rounded-xl bg-sunken ${post ? "h-28 w-21" : "size-16"}`}>
        {post?.platform === "instagram" ? (
          <InstagramThumb code={post.id} />
        ) : post ? (
          // eslint-disable-next-line @next/next/no-img-element -- through our own route: TikTok's image servers refuse other sites
          <img src={postThumbSrc(trip.id, meta?.url ?? url)} alt="" className="absolute inset-0 size-full object-cover" />
        ) : meta?.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a fresh preview, shown once
          <img src={meta.image} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center">
            <Icon name={LINK_ICON[meta?.kind ?? c.kind]} className={`size-6 ${loading ? "animate-pulse" : ""}`} />
          </span>
        )}
        {post && (
          <span className="absolute top-1 left-1 flex size-6 items-center justify-center rounded-full bg-black/50 text-white">
            <Icon name={LINK_ICON[meta?.kind ?? c.kind]} className="size-3.5" />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-muted">{post?.label ?? meta?.site ?? c.site}</span>
        <span className="line-clamp-3 text-base leading-snug font-semibold">{loading ? "Getting the preview…" : (title ?? url.replace(/^https?:\/\/(www\.)?/, ""))}</span>
        {meta?.description && <span className="block truncate text-sm text-muted">{meta.description}</span>}
      </span>
    </li>
  );
}
