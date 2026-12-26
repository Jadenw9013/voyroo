"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { mapLayout, mapPoints, type StoryPoint } from "./storyMapLayout";
import world from "./story-world.json";
import "./story-map.css";

export type { StoryPoint } from "./storyMapLayout";

export interface StoryMapProps {
  points: readonly StoryPoint[];
  activeId?: string;
  dense?: boolean;
}

type Sheet = { land: string; water: string; rivers: string; borders: string };
const atlas = new Map<number, Promise<Sheet>>();

// Only immutable, local, continent-sized files. A guest's coordinates, names
// and invitation URL never go into a request or a third-party mapping SDK.
function readSheet(key: number) {
  const loaded = atlas.get(key);
  if (loaded) return loaded;
  const request = fetch("/atlas/v1-" + key + ".json", { credentials: "omit", referrerPolicy: "no-referrer" })
    .then(async (response) => {
      if (!response.ok) throw Error("Map unavailable");
      const data = (await response.json()) as Sheet;
      if (![data.land, data.water, data.rivers, data.borders].every((v) => typeof v === "string"))
        throw Error("Map unavailable");
      return data;
    })
    .catch((error) => {
      atlas.delete(key);
      throw error;
    });
  atlas.set(key, request);
  return request;
}

function useSheets(ids: string) {
  const [result, setResult] = useState<{ ids: string; data: Sheet[] | null }>();
  useEffect(() => {
    if (!ids) return;
    let active = true;
    Promise.all(ids.split(",").map((id) => readSheet(Number(id)))).then(
      (data) => {
        if (active) setResult({ ids, data });
      },
      () => {
        if (active) setResult({ ids, data: null });
      },
    );
    return () => {
      active = false;
    };
  }, [ids]);
  return result?.ids === ids ? result.data : undefined;
}

/** Pass only public stops or approved city centers, in the order used in the story. */
export function StoryMap({ points, activeId, dense = false }: StoryMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  useEffect(() => {
    const el = container.current!;
    const resize = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 1 || rect.height < 1) return;
      const width = Math.round(rect.width),
        height = Math.round(rect.height);
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  const { width: w, height: h } = size;
  const available = useMemo(() => mapPoints(points), [points]);
  const requested = useMemo(
    () => (w && h ? mapLayout(available, activeId, w, h, dense) : null),
    [available, activeId, w, h, dense],
  );
  const tileKey = requested?.sheets.map((s) => s.key).join(",") || "";
  const data = useSheets(tileKey);
  // The bundled coastline is deliberately small. Don't enlarge it to city
  // scale when the local detail sheet isn't available.
  const projection = useMemo(
    () => (tileKey && !data ? mapLayout(available, activeId, w, h, dense, true) : requested),
    [tileKey, data, available, activeId, w, h, dense, requested],
  );
  const caption = available.length
    ? "Map of " + available.map((p) => p.name + (p.id === activeId ? " (highlighted)" : "")).join(", ")
    : "Locations to confirm";
  return (
    <div className="story-map" ref={container}>
      {projection && (
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={caption} focusable="false">
          <defs>
            <filter id={id + "shore"} filterUnits="userSpaceOnUse" x="-10" y="-10" width={w + 20} height={h + 20}>
              <feMorphology in="SourceAlpha" operator="dilate" radius="4" result="shelf" />
              <feFlood floodColor="#c4ece1" floodOpacity=".65" />
              <feComposite in2="shelf" operator="in" result="coast" />
              <feMerge>
                <feMergeNode in="coast" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <pattern id={id + "paper"} width="4" height="4" patternUnits="userSpaceOnUse">
              <circle cx=".5" cy=".5" r=".5" fill="#30554e" opacity=".09" />
            </pattern>
          </defs>
          <g filter={`url(#${id}shore)`}>
            <g
              transform={`translate(${projection.x0} ${projection.y0}) scale(${projection.sx / 1000} ${projection.sy / 1000})`}
              className="story-map-land"
              fillRule="evenodd"
            >
              {data && tileKey
                ? data.map((d, i) => (
                    <g key={projection.sheets[i].key} transform={`translate(${projection.sheets[i].offset * 1000} 0)`}>
                      <path d={d.land} />
                      <path d={d.water} className="story-map-lakes" />
                      <path d={d.rivers} className="story-map-rivers" vectorEffect="non-scaling-stroke" />
                      <path d={d.borders} className="story-map-borders" vectorEffect="non-scaling-stroke" />
                    </g>
                  ))
                : projection.worlds.map((offset) => (
                    <path d={world} key={offset} transform={`translate(${offset * 1000} 0)`} />
                  ))}
            </g>
          </g>
          <rect width={w} height={h} fill={`url(#${id}paper)`} />
          <path d={projection.grid} fill="none" stroke="#204e46" strokeOpacity=".17" strokeWidth=".85" />
          {!projection.dense && (
            <g transform={`translate(${w - 28} 36)`} className="story-map-north">
              <text y="-13" fontSize="12" fontWeight="800" textAnchor="middle">
                N
              </text>
              <path d="M0 -9 L7 10 L0 6 L-7 10Z" stroke="currentColor" strokeWidth="1.5" fill="#fffdf5" />
              <path d="M0 -9L0 6L-7 10Z" fill="currentColor" />
            </g>
          )}
          {!projection.dense && !!available.length && (
            <g className="story-map-scale" transform={`translate(17 ${h - 13})`}>
              <path d={`M0 -5V0H${projection.scaleWidth}V-5`} stroke="currentColor" strokeWidth="1.5" fill="none" />
              <text y="-9" fontSize={12} fontWeight="650">
                {projection.scaleKm} km
              </text>
              <text x={w - 33} y="0" textAnchor="end" fontSize={12}>
                {data === null ? "Regional overview" : ""}
              </text>
            </g>
          )}
          {[...projection.labels].reverse().map(({ id: key, x, y, active, label }) => (
            <g key={key}>
              <circle cx={x} cy={y} r={active ? 10 : 6.5} fill="#fffcf1" stroke="#203f40" strokeWidth={active ? 2 : 1} />
              <circle cx={x} cy={y} r={active ? 7.5 : 4.5} fill={active ? "#ffbb42" : "#155849"} />
              {active && <circle cx={x} cy={y} r="3" fill="#163d3e" />}
              {label && (
                <g transform={`translate(${label.x} ${label.y})`}>
                  {active && (
                    <rect
                      x={-label.width / 2}
                      y={-projection.font / 2 - 4}
                      width={label.width}
                      height={projection.font + 8}
                      rx="3"
                      fill="#153b3d"
                    />
                  )}
                  <text
                    className={active ? "story-map-featured" : "story-map-place"}
                    textAnchor="middle"
                    fontSize={projection.font}
                    fontWeight="700"
                    dy=".33em"
                  >
                    {label.text}
                  </text>
                </g>
              )}
            </g>
          ))}
        </svg>
      )}
      {projection && !!available.length && data !== null && (
        <a
          className="story-map-credit"
          data-dense={projection.dense}
          href="/atlas/credits.html"
          rel="noopener noreferrer"
          target="_blank"
          referrerPolicy="no-referrer"
        >
          Map credits
        </a>
      )}
      {!available.length && (
        <span className="story-map-empty" aria-hidden="true">
          Locations to confirm
        </span>
      )}
    </div>
  );
}
