"use client";

import { coordsFromMapsUrl } from "@/domain/geo";
import { modeLabel } from "@/domain/journey";
import { isZone, wallTimeIssue } from "@/domain/time";
import type { Item, Journey, Place, Trip, When } from "@/domain/types";
import { field, label } from "@/ui/kit";
import { ClockCheck, ZoneField } from "./LocalClock";

export function journeyProblem(j: Journey, trip: Trip) {
  if (j.target) {
    if (!j.target.date || !j.target.time || !isZone(j.target.tz ?? trip.tz)) return "Set the target date, time and zone, or clear the target.";
    const issue = wallTimeIssue(j.target, trip.tz);
    if (issue) return issue;
  }
  if (j.bundleId && !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(j.bundleId)) return "Use a short lowercase label for this ticket, with no spaces.";
  if (j.durationMin != null && j.durationMax != null && j.durationMin > j.durationMax) return "The shortest travel time must be less than or equal to the longest.";
  return null;
}

export function JourneyFields({ trip, item, value, change }: {
  trip: Trip; item: Item; value: Journey; change: (value: Journey) => void;
}) {
  const zone = item.end?.tz ?? item.start?.tz ?? trip.tz;
  const update = (patch: Partial<Journey>) => change({ ...value, ...patch });
  const target = (patch: Partial<When>) => update({ target: { date: item.end?.date ?? item.start?.date ?? trip.startDate, tz: zone, ...value.target, ...patch } });
  const choices = trip.items.filter((i) => i.id !== item.id && i.start && (i.kind === "flight" || i.kind === "transport") && i.stage !== "cancelled");
  return <>
    {item.kind !== "flight" && <label className={label}>Mode
      <select className={field} value={value.mode} onChange={(event) => update({ mode: event.target.value as Journey["mode"] })}>
        {Object.entries(modeLabel).map(([mode, name]) => mode !== "flight" && <option key={mode} value={mode}>{name}</option>)}
      </select>
    </label>}
    <label className={label}>Service number
      <input className={field} value={value.service ?? ""} maxLength={200} onChange={(e) => update({ service: e.target.value || undefined })} />
    </label>
    {(["origin", "destination"] as const).map((side) => {
      const p = value[side];
      const terminal = side === "origin" ? "departureTerminal" : "arrivalTerminal";
      const editPlace = (patch: Place) => {
        // A new location invalidates a pin and a link to the old address.
        const updated = { ...p, mapsUrl: undefined, lat: undefined, lng: undefined, ...patch };
        update({ [side]: updated.name || updated.address || updated.mapsUrl ? updated : undefined });
      };
      return <fieldset key={side} className="flex min-w-0 flex-col gap-2 border-t border-line pt-2">
        <legend className="pr-3 text-lg font-semibold">{side === "origin" ? "From" : "To"}</legend>
        <label className={label}>Place or station
          <input className={field} maxLength={200} value={p?.name ?? ""} onChange={(e) => editPlace({ name: e.target.value || undefined })} />
        </label>
        <label className={label}>Terminal or exit
          <input className={field} maxLength={300} value={value[terminal] ?? ""} onChange={(e) => update({ [terminal]: e.target.value || undefined })} />
        </label>
        <label className={label}>Address in local script
          <input className={field} maxLength={300} value={p?.address ?? ""} onChange={(e) => editPlace({ address: e.target.value || undefined })} />
        </label>
        <label className={label}>Maps link
          <input className={field} type="url" value={p?.mapsUrl ?? ""} onChange={(e) => editPlace({ mapsUrl: e.target.value || undefined, ...coordsFromMapsUrl(e.target.value, true) })} />
        </label>
      </fieldset>;
    })}
    <label className={label}>Where to meet
      <input className={field} value={value.pickup ?? ""} maxLength={300} onChange={(e) => update({ pickup: e.target.value || undefined })} />
    </label>
    {choices.length > 0 && <label className={label}>Pick up after
      <select className={field} value={value.afterId ?? ""} onChange={(e) => update({ afterId: e.target.value || undefined })}>
        <option value="">No linked arrival</option>
        {choices.map((i) => <option key={i.id} value={i.id}>{i.end?.date ?? i.start?.date} · {i.title}</option>)}
      </select>
    </label>}
    <label className={label}>Overnight coverage
      <select className={field} value={value.overnight == null ? "" : String(value.overnight)} onChange={(e) => update({ overnight: e.target.value === "" ? undefined : e.target.value === "true" })}>
        <option value="">Use scheduled times</option>
        <option value="true">Sleep in transit</option>
        <option value="false">Need a separate stay</option>
      </select>
    </label>
    <label className={label}>Transfer notes, luggage and exits
      <textarea className={field} value={value.transfer ?? ""} onChange={(e) => update({ transfer: e.target.value || undefined })} />
    </label>
    <fieldset className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
      <legend className="mb-2 font-semibold">Estimated travel time in minutes</legend>
      {(["durationMin", "durationMax"] as const).map((k) => <label className={label} key={k}>{k === "durationMin" ? "Shortest" : "Longest"}
        <input type="number" min={0} max={43200} className={field} value={value[k] ?? ""} onChange={(e) => update({ [k]: e.target.value ? Number(e.target.value) : undefined })} />
      </label>)}
    </fieldset>
    <label className={label}>Target arrival time (unscheduled)
      <input type="time" className={field} value={value.target?.time ?? ""} onChange={(e) => e.target.value ? target({ time: e.target.value, fold: undefined }) : update({ target: undefined })} />
    </label>
    {value.target && <>
      <label className={label}>Target date
        <input type="date" className={field} value={value.target.date} onChange={(e) => target({ date: e.target.value, fold: undefined })} />
      </label>
      <ZoneField title="Target arrival zone" value={value.target.tz ?? trip.tz} change={(tz) => target({ tz, fold: undefined })} common={[zone, trip.tz, trip.homeTz]} />
      <ClockCheck title="Target" when={value.target} tz={trip.tz} onPick={(fold) => target({ fold })} />
    </>}
    <label className={label}>Shared ticket label
      <input maxLength={64} className={field} placeholder="outbound" value={value.bundleId ?? ""} onChange={(e) => update({ bundleId: e.target.value.toLowerCase().replace(/\s+/g, "-") || undefined })} />
      <span className="text-base font-normal">Use one label across legs to count the ticket price once. Keep your confirmation number in Booking.</span>
    </label>
  </>;
}
