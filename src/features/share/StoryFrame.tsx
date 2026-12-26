"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { type StoryPoint } from "@/domain/storyGeography";
import { Icon } from "@/ui/Icon";
import "./story-frame.css";

const StoryMap = dynamic(() => import("./StoryMap").then((m) => m.StoryMap), {
  loading: () => (
    <span role="status" className="folio-loading">
      Drawing map…
    </span>
  ),
});

export function Credits() {
  return (
    <a className="folio-credit" target="_blank" rel="noreferrer" href="/places/credits.html">
      Photo credits
    </a>
  );
}

type StoryProps = {
  title: string;
  label: string;
  text: string;
  date?: string;
  through?: string;
  time?: string;
  photo?: string;
  caption?: string;
  focus?: number;
  cover?: boolean;
  route?: boolean;
  points: readonly StoryPoint[];
  active?: StoryPoint;
  children?: ReactNode;
  onPoint?: (id: string) => void;
  illustration?: ReactNode;
};

/** A date page still tells the reader something when there's no matching image or pin. */
function Calendar({ date, through }: { date: string; through?: string }) {
  const [year, month] = date.split("-").map(Number);
  const start = new Date(date.slice(0, 7) + "-01T12:00:00Z");
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (
    <div className="folio-calendar" aria-hidden>
      <div>
        <div className="folio-month">
          {start.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })} <span>{year}</span>
        </div>
        <div className="folio-grid">
          {Array.from("MTWTFSS", (d, i) => (
            <b key={i}>{d}</b>
          ))}
          {Array.from({ length }, (_, i) => {
            const value = date.slice(0, 8) + String(i + 1).padStart(2, "0");
            return (
              <span
                key={i}
                style={i === 0 ? { gridColumn: ((start.getUTCDay() + 6) % 7) + 1 } : undefined}
                data-on={value >= date && value <= (through || date)}
              >
                {i + 1}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Mount once per page. Once an image fails we stop requesting it on this page. */
export function StoryFrame({
  title,
  label,
  text,
  time,
  photo,
  caption,
  focus = 50,
  cover,
  route,
  date,
  through,
  points,
  active,
  onPoint,
  children,
  illustration,
}: StoryProps) {
  const [failed, setFailed] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [loaded, setLoaded] = useState("");
  const source = photo && failed !== photo ? photo : "";
  // Don't spend an entire autoplay interval waiting for a slow remote search.
  useEffect(() => {
    if (!source || loaded === source || showMap) return;
    const wait = window.setTimeout(() => setFailed(source), source.startsWith("/places/") ? 6000 : 3500);
    return () => window.clearTimeout(wait);
  }, [source, loaded, showMap]);
  const hero = cover && !!source && !showMap;
  const map = !!points.length && (!source || showMap) && !illustration;
  const size = title.length > 95 ? "small" : title.length > 46 ? "medium" : "large";
  return (
    <div className="folio" data-layout={hero ? "hero" : route ? "route" : "spread"}>
      <div className="folio-spread">
        <div className="folio-art" data-map={map}>
          {illustration ||
            (map ? (
              <StoryMap points={points} activeId={active?.id} />
            ) : source ? (
              <>
                {loaded !== source && (
                  <span className="folio-loading" role="status">
                    Loading photo…
                  </span>
                )}
                {/* Serve the approved asset verbatim. A read-only photo URL must never pass through an optimizer. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="folio-photo"
                  src={source}
                  alt={caption || ""}
                  referrerPolicy="no-referrer"
                  fetchPriority="high"
                  style={{ objectPosition: "50% " + focus + "%", opacity: loaded === source ? 1 : 0 }}
                  onLoad={() => setLoaded(source)}
                  onError={() => setFailed(source)}
                />
                {source.startsWith("/places/") && (
                  <div className="folio-byline">
                    {caption && <span>{caption}</span>}
                    <Credits />
                  </div>
                )}
              </>
            ) : date ? (
              <Calendar date={date} through={through} />
            ) : (
              <div className="folio-idea">
                <Icon name="compass" className="size-16" />
                <span className="display-heading">Open plans</span>
              </div>
            ))}
        </div>
        <div className="folio-copy">
          <div className="folio-chapter">{label}</div>
          <h2 className="display-heading" data-size={size}>
            {title}
          </h2>
          {text && <p className="folio-detail">{text}</p>}
          {time && (
            <div className="folio-time">
              {time} <span>local time</span>
            </div>
          )}
          {route && onPoint && (
            <ol className="folio-key">
              {points.map((p, i) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onPoint(p.id)}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    {p.name}
                    <Icon name="chevronRight" className="size-5 shrink-0" />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {active && source && !cover && (
            <button type="button" className="folio-toggle" aria-pressed={showMap} onClick={() => setShowMap(!showMap)}>
              <Icon name={showMap ? "image" : "map"} className="size-5" />
              {showMap ? "Show photo" : "Show on map"}
            </button>
          )}
          {active && map && !source && !title.toLowerCase().includes(active.name.toLowerCase()) && active.name !== text && (
            <p className="folio-location">
              <Icon name="pin" className="size-5 shrink-0" />
              {active.name}
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
