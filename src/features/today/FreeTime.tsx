"use client";

import { PlaceImage } from "@/ui/PlaceImage";
import { useState } from "react";
import type { View } from "@/client/router";
import { useTrip } from "@/client/store";
import { ideas } from "@/domain/derive";
import { mostWanted, myReaction } from "@/domain/discuss";
import { itemPhotoUrl } from "@/domain/links";
import { formatDay } from "@/domain/time";
import { Icon } from "@/ui/Icon";
import { btn } from "@/ui/kit";
import { useCompose } from "../composer/Composer";

export function FreeTime({ day, go }: { day: string; go: (view: View) => void }) {
  const { trip, me, online } = useTrip();
  const compose = useCompose();
  const [pick, setPick] = useState<string>();
  const choices = mostWanted(ideas(trip).filter((item) =>
    ["activity", "food", "other"].includes(item.kind) && myReaction(item, me)?.vote !== "out",
  ));
  const idea = choices.find((item) => item.id === pick) ?? choices[0];
  const shuffle = () => {
    const rest = choices.filter((item) => item.id !== idea.id);
    setPick(rest[Math.floor(Math.random() * rest.length)].id);
  };
  if (!idea && !online) return null;
  return (
    <section aria-label="Free time" className="flex flex-col gap-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="display-heading text-2xl">A little detour</h2>
        {choices.length > 1 && <button type="button" onClick={shuffle} className="min-h-11 font-semibold text-accent underline underline-offset-4">Shuffle ideas</button>}
      </div>
      {idea && <div aria-live="polite">
        <button type="button" className="flex w-full items-center gap-4 text-left hover:text-accent" onClick={() => go({ tab: "item", itemId: idea.id })}>
          <PlaceImage fallback="compass" width={108} height={84} src={itemPhotoUrl(idea, trip)} className="h-20 w-24 rounded-sm bg-sunken object-cover" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-muted">From your saved ideas</span>
            <span className="text-lg font-semibold wrap-anywhere">{idea.title}</span>
          </span>
          <Icon name="chevronRight" />
        </button>
      </div>}
      {online && <button type="button" className={`${btn.secondary} self-start`} onClick={() => compose({
        ask: true, day, text: `What could we do in our free time on ${formatDay(day)}? Find a gap in the itinerary and suggest two fun options near our stops, with travel time. Don't change the plan.`,
      })}><Icon name="message" />Ask Voyroo for ideas</button>}
    </section>
  );
}
