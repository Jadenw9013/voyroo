"use client";

import { useId } from "react";
import { wallInstants, wallTimeIssue } from "@/domain/time";
import type { When } from "@/domain/types";
import { field, label } from "@/ui/kit";

export function ZoneField({ title, value, change, common }: {
  title: string; value: string; change: (tz: string) => void; common: (string | undefined)[];
}) {
  const id = useId();
  const zones = [...new Set([...common, "UTC", ...(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [])])];
  return <label className={label}>{title}
    <input list={id} value={value} onChange={(event) => change(event.target.value)}
      autoComplete="off" spellCheck={false} className={field} placeholder="Europe/Lisbon" />
    <datalist id={id}>{zones.map((z) => z ? <option key={z} value={z} /> : null)}</datalist>
  </label>;
}

export function ClockCheck({ title, when, tz, onPick }: {
  title: string; when: When | null; tz: string; onPick: (fold: When["fold"]) => void;
}) {
  const issue = wallTimeIssue(when, tz);
  if (!when?.time) return null;
  if (wallInstants(when, tz).length !== 2) return issue ? <p role="alert" className="font-semibold text-danger">{title} · {issue}</p> : null;
  return <label className={label}>
    {title} · The clock repeats this hour
    <select className={field} value={when.fold ?? ""} onChange={(e) => onPick((e.target.value || undefined) as When["fold"])}>
      <option value="">Choose which occurrence</option>
      <option value="earlier">First, before the clock changes</option>
      <option value="later">Second, after the clock changes</option>
    </select>
  </label>;
}
