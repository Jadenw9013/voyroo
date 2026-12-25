"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useTrip } from "@/client/store";
import { useClock } from "@/client/hooks";
import { phase } from "@/domain/derive";
import { formatDay, formatTime } from "@/domain/time";
import { Icon } from "@/ui/Icon";
import { Sheet } from "@/ui/Sheet";
import { btn, field, label } from "@/ui/kit";
import { TripPasscode } from "./TripPasscode";
import { presentation } from "../share/presentation";
import { Presentation } from "../share/TripSlideshow";

const Organizer = dynamic(() => import("../proposal/Organizer").then(m=>m.Organizer));

/** Share the live workspace or a readable copy for the group chat. */
export function ShareTrip({ onClose }: { onClose: () => void }) {
  const { trip, tripId, syncedAt } = useTrip();
  const now = useClock(syncedAt);
  const [organizing,setOrganizing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState("");
  const [viewPath, setViewPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [slideFeedback, setSlideFeedback] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/t/${tripId}/preview`, { cache: "no-store", signal: abort.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Couldn't load the viewing link.");
      setViewPath(data.path);
    }).catch((reason) => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "Couldn't load the viewing link."); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [tripId]);
  const invite = `${window.location.origin}/t/${tripId}/join`;
  const items = [...trip.items].sort((a, b) => (a.start ? `${a.start.date} ${a.start.time || ""}` : "z").localeCompare(b.start ? `${b.start.date} ${b.start.time || ""}` : "z"));
  const lines = [trip.name, `${trip.destination} · ${trip.startDate} to ${trip.endDate}`, `Times are local (${trip.tz}).`];
  let day = "";
  for (const item of items) {
    const next = item.start?.date || "Ideas";
    if (next !== day) { lines.push("", next === "Ideas" ? next : `${formatDay(next)}, ${next.slice(0, 4)}`); day = next; }
    lines.push(`• ${item.start?.time ? `${formatTime(item.start.time)}${item.start.tz && item.start.tz !== trip.tz ? ` (${item.start.tz})` : ""} — ` : ""}${item.title}${item.place?.name ? ` · ${item.place.name}` : ""}${item.booking ? ` (${item.booking.state === "booked" ? "booked" : "to book"})` : ""}`);
    const leg = item.journey;
    if (leg && (leg.origin?.name || leg.destination?.name)) lines.push("  " + [leg.origin?.name, leg.destination?.name].filter(Boolean).join(" → "));
    if (item.end) lines.push(`  Until ${item.end.date}${item.end.time ? ` ${formatTime(item.end.time)}` : ""}${item.end.tz ? ` (${item.end.tz})` : ""}`);
  }
  if (!items.length) lines.push("", "We’re still putting the itinerary together.");
  lines.push("", "Shared from Voyroo");
  const itinerary = lines.join("\n");
  const invitation = `Join our ${trip.name} trip on Voyroo:\n${invite}\nAsk me for the trip passcode.`;

  async function copy(text: string, message: string, slideshow = false) {
    setSlideFeedback(slideshow);
    setStatus(""); setManual("");
    try { await navigator.clipboard.writeText(text); setStatus(message); }
    catch { setManual(text); setStatus("Select and copy the text below."); }
  }
  async function share() {
    setSlideFeedback(false);
    setStatus(""); setManual("");
    if (!navigator.share) { await copy(invitation, "Invite copied. Paste it into your group chat."); return; }
    try { await navigator.share({ title: trip.name, text: invitation }); setStatus("Invite shared."); }
    catch (error) { if (!(error instanceof Error && error.name === "AbortError")) await copy(invitation, "Invite copied. Paste it into your group chat."); }
  }
  async function updatePreview(method: "POST" | "DELETE", slideshow = false) {
    setSlideFeedback(slideshow);
    setBusy(true); setError(""); setStatus(""); setManual("");
    try {
      const response = await fetch(`/api/t/${tripId}/preview`, { method });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Couldn't update the viewing link.");
      setViewPath(data.path);
      if (method === "DELETE") setStatus("The viewing link and slideshow are now off.");
      else if (slideshow) await copy(`${window.location.origin}${data.path}#slideshow`, "Slideshow link copied. Paste it into your group chat.", true);
      else await copy(`${window.location.origin}${data.path}`, "Viewing link copied. Anyone with it can open the itinerary.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Couldn't update the viewing link."); }
    finally { setBusy(false); }
  }

  const feedback = <>
    {status && <p role="status" className="mt-4 text-sm font-semibold text-accent">{status}</p>}
    {manual && <textarea aria-label="Text to copy" className={`${field} mt-3 min-h-28`} readOnly value={manual} onFocus={(event) => event.currentTarget.select()} />}
  </>;
  if (organizing) return <Organizer onClose={onClose} back={()=>setOrganizing(false)}/>;
  if (previewing) return <Presentation slides={presentation(trip, now)} onDone={() => setPreviewing(false)} />;
  const before = phase(trip,now)==="before";
  const proposal = <section className="border-b border-line pb-4">
    <button type="button" aria-haspopup="dialog" className={(before?btn.primary:btn.secondary)+" w-full"} onClick={()=>setOrganizing(true)}>Ask for responses<Icon name="chevronRight"/></button>
    <p className="mt-2">Friends can review your proposal and reply privately to the organizer. No account or passcode required.</p>
  </section>;
  return <Sheet open onClose={onClose} title="Share trip" aboveContent={<TripPasscode />}>
    {before&&proposal}
    <section className="border-t border-line py-4">
      <h3 className="display-heading text-2xl leading-tight">Share itinerary</h3><p className="my-2 text-base text-muted">Anyone with the link can see the itinerary without signing in. Notes and confirmations stay private. Turning off the link also disables the slideshow.</p>
      {viewPath && <label className={label}>Viewing link<input readOnly value={`${window.location.origin}${viewPath}`} onFocus={(event) => event.currentTarget.select()} className={`${field} mt-1`} /></label>}
      <div className="mt-3 flex flex-wrap gap-2">{viewPath ? <><button type="button" disabled={busy} className={before?btn.secondary:btn.primary} onClick={() => void copy(`${window.location.origin}${viewPath}`, "Viewing link copied. Ready to share.")}><Icon name="copy" />Copy viewing link</button><a href={viewPath} target="_blank" rel="noreferrer" className={btn.secondary}>Open preview<Icon name="external" /></a><button type="button" disabled={busy} className={btn.quiet} onClick={() => void updatePreview("DELETE")}>{busy ? "Turning off…" : "Turn off viewing link"}</button></> : <button type="button" disabled={loading || busy} className={before?btn.secondary:btn.primary} onClick={() => void updatePreview("POST")}><Icon name="share" />{loading ? "Loading…" : busy ? "Creating link…" : "Create viewing link"}</button>}</div>
      {!slideFeedback && error && <p role="alert" className="mt-3 text-sm">{error}</p>}
    </section>
    <section className="py-3">
      <h3 className="text-lg font-bold">{phase(trip, now) === "after" ? "Relive the trip" : "Photo slideshow"}</h3>
      <p className="my-2 text-base text-muted">Share the highlights as a photo slideshow. Anyone with the link can also read the itinerary.</p>
      <div className="flex flex-wrap gap-2">
        {viewPath ? (
          <>
            <button type="button" disabled={busy} className={`${btn.secondary} flex-1`} onClick={() => void copy(`${window.location.origin}${viewPath}#slideshow`, "Slideshow link copied. Paste it into your group chat.", true)}>
              <Icon name="copy" />Copy slideshow<span className="sr-only"> link</span>
            </button>
            <a href={`${viewPath}#slideshow`} target="_blank" rel="noreferrer" className={btn.secondary}>Preview<span className="sr-only"> slideshow</span><Icon name="external" className="size-4" /></a>
          </>
        ) : (
          <>
            <button type="button" disabled={loading || busy} className={`${btn.secondary} grow`} onClick={() => void updatePreview("POST", true)}>
              <Icon name="image" />{busy && slideFeedback ? "Creating slides…" : "Create slideshow link"}
            </button>
            <button type="button" className={btn.secondary} onClick={() => setPreviewing(true)} aria-haspopup="dialog" aria-label="Preview slideshow privately">Preview</button>
          </>
        )}
      </div>
      {slideFeedback && feedback}
      {slideFeedback && error && <p role="alert" className="mt-3 text-sm">{error}</p>}
    </section>
    <section className="pb-4">
      <h3 className="text-lg font-bold">Send as text</h3><p className="my-2 text-base text-muted">Copy the current plan with dates, times, places and booking status into a message or email.</p>
      <button type="button" className={btn.secondary} onClick={() => void copy(itinerary, "Itinerary copied. Ready to send to your travel group.")}><Icon name="plan" />Copy itinerary</button>
    </section>
    {!before&&proposal}
    <section className="border-t border-line py-5">
      <h3 className="display-heading text-2xl leading-tight">Invite to edit</h3>
      <p className="my-2 text-base text-muted">Everyone joins the same trip and sees the latest changes. Send your trip passcode separately. Once they join with Google, the trip stays in their account.</p>
      <label className={label}>Trip invite link<input className={`${field} mt-1`} readOnly value={invite} onFocus={(event) => event.currentTarget.select()} /></label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btn.secondary} onClick={() => void share()}><Icon name="share" />Share invite</button>
        <button type="button" className={btn.secondary} onClick={() => void copy(invitation, "Invite copied. Paste it into your group chat.")}><Icon name="copy" />Copy invite</button>
      </div>
    </section>
    {!slideFeedback && feedback}
  </Sheet>;
}
