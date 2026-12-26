"use client";

import Image from "next/image";
import { useState } from "react";
import { useTrip } from "@/client/store";
import { proposalCover } from "@/domain/proposalMedia";
import { covers, defaultProposalSettings, questionLabels, type ProposalSettings } from "@/domain/pitch";
import { formatDay, isZone, tripDates, wallTimeIssue } from "@/domain/time";
import { btn, field, label } from "@/ui/kit";
import { ClockCheck, ZoneField } from "../item/LocalClock";

type Settings = ProposalSettings;
type Question = Settings["questions"][number];
const toggle = <T,>(list: T[], k: T) => (list.includes(k) ? list.filter((q) => q !== k) : [...list, k]);
const choice = "flex min-h-11 items-center gap-3 py-1 text-base";
const check = "size-5 shrink-0 accent-accent";
const disclosure = "min-h-12 cursor-pointer py-3 text-lg font-bold";
function CoverPicker({ settings, update }: { settings: Settings; update: (next: Partial<Settings>) => void }) {
  const [failed, setFailed] = useState("");
  const { route, cover, focus } = settings;
  const choices = (Object.keys(covers) as Settings["cover"][]).filter(
    (key) => key === "route" || key === cover || proposalCover({ route, cover: key }),
  );
  const photo = proposalCover({ route, cover });
  const visible = photo && photo.src !== failed;
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
        <label className={label}>
          Cover
          <select className={field} value={cover} onChange={(e) => update({ cover: e.target.value as Settings["cover"] })}>
            {choices.map((key) => (
              <option key={key} value={key}>
                {covers[key].title}
              </option>
            ))}
          </select>
        </label>
        {visible && (
          <label className={label}>
            Vertical crop · {focus}%
            <input
              type="range"
              min={0}
              max={100}
              value={focus}
              className="min-h-11 w-full accent-accent"
              onChange={(e) => update({ focus: +e.target.value })}
            />
          </label>
        )}
      </div>
      {visible ? (
        <figure>
          <Image
            src={photo.src}
            alt=""
            width={1360}
            height={760}
            unoptimized
            onError={() => setFailed(photo.src)}
            className="aspect-video w-full rounded-xl object-cover"
            style={{ objectPosition: "center " + focus + "%" }}
          />
          <figcaption className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-muted">
            <span>{photo.label}</span>
            {photo.credit && (
              <a
                className="inline-block py-1 underline underline-offset-4"
                href="/places/credits.html"
                target="_blank"
                rel="noreferrer"
              >
                Photo credits
              </a>
            )}
          </figcaption>
        </figure>
      ) : cover !== "route" ? (
        <p className="text-sm text-muted" role="status">
          This photo is unavailable for your route. Guests will see the route and dates.
        </p>
      ) : null}
    </div>
  );
}

export function EditProposal({ settings: s, change }: { settings: Settings; change: (next: Settings) => void }) {
  const { trip } = useTrip();
  const template = defaultProposalSettings(trip);

  const update = (set: Partial<Settings>) => change({ ...s, ...set });
  const setDeadline = (set: Partial<NonNullable<Settings["deadline"]>>) =>
    update({ deadline: { date: "", time: "18:00", tz: trip.tz, ...s.deadline, ...set } });
  const reorder = (id: string, step: number) => {
    const list = s.highlightIds.slice(),
      i = list.indexOf(id);
    list.splice(i, 1);
    list.splice(i + step, 0, id);
    update({ highlightIds: list });
  };
  const stops = new Map(s.stops.map((stop) => [stop.id, stop]));
  const available = new Map(template.stops.map((stop) => [stop.id, stop]));
  const items = new Map(trip.items.map((i) => [i.id, i]));
  const deadline = s.deadline;
  return (
    <div className="grid min-w-0 gap-5 wrap-anywhere lg:grid-cols-2 lg:gap-10">
      <div className="min-w-0 space-y-4">
        <h3 className="display-heading text-3xl">The invitation</h3>
        <label className={label}>
          Proposal title
          <input required className={field} maxLength={200} value={s.title} onChange={(e) => update({ title: e.target.value })} />
        </label>
        <label className={label}>
          Route · separate cities with arrows or commas
          <input
            className={field}
            key={s.route.join("|")}
            defaultValue={s.route.join(" → ")}
            onBlur={(e) => {
              const value = e.target.value.trim();
              // Keep existing qualified names such as “Krabi, Thailand” intact on focus and blur.
              if (value === s.route.join(" → ")) return;
              update({
                route: value
                  .split(/→|->|,/)
                  .map((t) => t.trim())
                  .filter(Boolean),
              });
            }}
          />
        </label>
        <CoverPicker settings={s} update={update} />
        <label className={label}>
          Why go?
          <textarea
            rows={2}
            className={field}
            maxLength={400}
            value={s.summary}
            onChange={(e) => update({ summary: e.target.value })}
          />
        </label>
        <label className={label}>
          Still to confirm
          <textarea
            rows={2}
            placeholder="What’s uncertain or needs a group decision?"
            className={field}
            maxLength={400}
            value={s.caveat}
            onChange={(e) => update({ caveat: e.target.value })}
          />
        </label>
        <div className="border-t border-line py-3">
          <p className="mb-2 text-lg font-bold">{tripDates(trip)}</p>
          <label className={label}>
            Weekdays off {s.inferredPto ? "· Mon–Fri estimate, before holidays" : ""}
            <input
              type="number"
              min={0}
              max={3660}
              className={field}
              value={s.ptoDays}
              onChange={(e) => update({ ptoDays: +e.target.value, inferredPto: false })}
            />
          </label>
          <label className={choice}>
            <input
              className={check}
              type="checkbox"
              checked={s.showBudget}
              onChange={(e) => update({ showBudget: e.target.checked })}
            />
            Show the estimated range and cost breakdown
          </label>
          <p className="text-muted">
            {s.showBudget
              ? "Review every amount before publishing. Actual payments stay private."
              : "Prices are hidden, including optional costs."}
          </p>
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        <h3 className="display-heading text-3xl">The decision</h3>
        <label className={label}>
          Reply deadline (optional)
          <input
            type="date"
            value={deadline?.date || ""}
            className={field}
            onChange={(e) =>
              e.target.value ? setDeadline({ date: e.target.value, fold: undefined }) : update({ deadline: undefined })
            }
          />
        </label>
        {deadline && (
          <>
            <label className={label}>
              Reply by
              <input
                type="time"
                required
                value={deadline.time || ""}
                className={field}
                onChange={(e) => setDeadline({ time: e.target.value, fold: undefined })}
              />
            </label>
            <ZoneField
              title="Deadline time zone"
              value={deadline.tz || ""}
              change={(tz) => setDeadline({ tz, fold: undefined })}
              common={[trip.homeTz, trip.tz]}
            />
            {deadline.tz && isZone(deadline.tz) && wallTimeIssue(deadline, deadline.tz) && (
              <ClockCheck title="Reply deadline" when={deadline} tz={deadline.tz} onPick={(fold) => setDeadline({ fold })} />
            )}
          </>
        )}
        <details className="border-t border-line">
          <summary className={disclosure}>Questions · {s.questions.length} selected</summary>
          <p>The name and decision are required. Everything else is optional and visible only to you.</p>
          {(Object.keys(questionLabels) as Question[]).map((q) => (
            <label key={q} className={choice}>
              <input
                type="checkbox"
                checked={s.questions.includes(q)}
                className={check}
                onChange={() => update({ questions: toggle(s.questions, q) })}
              />
              {questionLabels[q]}
            </label>
          ))}
        </details>
        <details className="border-t border-line">
          <summary className={disclosure}>Slideshow · {s.highlightIds.length} highlights</summary>
          <ol>
            {s.highlightIds.map((id, i) => (
              <li key={id} className="flex flex-wrap items-center gap-2 border-b border-line py-2">
                <span className="flex-1">
                  {i + 1}. {stops.get(id)?.title || "Removed stop"}
                </span>
                <button
                  type="button"
                  className={btn.quiet}
                  aria-label={"Move highlight " + (i + 1) + " up"}
                  disabled={i === 0}
                  onClick={() => reorder(id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={btn.quiet}
                  aria-label={"Move highlight " + (i + 1) + " down"}
                  disabled={i === s.highlightIds.length - 1}
                  onClick={() => reorder(id, 1)}
                >
                  ↓
                </button>
                <button type="button" className={btn.quiet} onClick={() => update({ highlightIds: toggle(s.highlightIds, id) })}>
                  Remove
                </button>
              </li>
            ))}
          </ol>
          <p className="py-2">Choose more highlights under Itinerary &amp; options.</p>
        </details>
        <details className="border-y border-line">
          <summary className={disclosure}>Itinerary &amp; options · {s.stops.length} stops</summary>
          <p>
            Edit the labels your friends will see. Keep private pickup points, people and booking codes out of the invitation.
          </p>
          {template.stops.map(({ id, title }) => {
            const when = items.get(id)?.start;
            const active = stops.get(id);
            return (
              <div key={id} className="border-t border-line py-2">
                <label className={choice}>
                  <input
                    type="checkbox"
                    className={check}
                    checked={!!active}
                    onChange={() =>
                      active
                        ? update({
                            stops: s.stops.filter((t) => t.id !== id),
                            highlightIds: s.highlightIds.filter((k) => k !== id),
                            optionalIds: s.optionalIds.filter((k) => k !== id),
                          })
                        : update({ stops: [...s.stops, available.get(id)!] })
                    }
                  />
                  <span>
                    {when ? formatDay(when.date) : "Idea"} · {title}
                  </span>
                </label>
                {active && (
                  <>
                    <input
                      aria-label={"Guest label for " + title}
                      className={field}
                      maxLength={200}
                      value={active.title}
                      onChange={(e) => update({ stops: s.stops.map((t) => (t.id === id ? { ...t, title: e.target.value } : t)) })}
                    />
                    <div className="flex flex-wrap gap-x-5">
                      <label className={choice}>
                        <input
                          type="checkbox"
                          className={check}
                          checked={s.highlightIds.includes(id)}
                          onChange={() => update({ highlightIds: toggle(s.highlightIds, id) })}
                        />
                        Highlight
                      </label>
                      <label className={choice}>
                        <input
                          type="checkbox"
                          className={check}
                          checked={s.optionalIds.includes(id)}
                          onChange={() => update({ optionalIds: toggle(s.optionalIds, id) })}
                        />
                        Optional
                      </label>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </details>
        <p className="text-muted">
          Only the reviewed invitation goes to friends. Private notes, exact addresses, passcodes and receipts stay on your trip.
        </p>
      </div>
    </div>
  );
}
