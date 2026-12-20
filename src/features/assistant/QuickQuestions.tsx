"use client";

import { type View, useView } from "@/client/router";
import { useTrip } from "@/client/store";
import { formatDay } from "@/domain/time";
import type { Item } from "@/domain/types";
import { Icon, type IconName } from "@/ui/Icon";

interface Question {
  icon: IconName;
  label: string;
  text: string;
}

function firstQuestion(view: View, item: Item | null, day: string | null, located: boolean): Question {
  if (item?.kind === "flight") return { icon: "plane", label: "Airport", text: "When should we get to the departure airport?" };
  if (item) return {
    icon: "directions", label: "Directions",
    text: located ? "How do I get to this stop from here?" : "How do we get here from the previous stop?",
  };
  if (day) return { icon: "today", label: formatDay(day), text: `What’s on for ${formatDay(day)}?` };
  if (view.tab === "expenses") return { icon: "wallet", label: "Balances", text: "Who owes whom for this trip?" };
  if (view.tab === "todo" && view.section === "packing") return { icon: "backpack", label: "Packing", text: "What should I pack for our activities and the weather?" };
  if (view.tab === "todo") return { icon: "todo", label: "To-do", text: "What still needs booking?" };
  if (view.tab === "plan" && view.section === "ideas") return { icon: "heart", label: "Top picks", text: "Which ideas has our group voted for?" };
  return { icon: "clock", label: "Next stop", text: "What’s next?" };
}

interface Props {
  item: Item | null;
  day: string | null;
  located: boolean;
  disabled: boolean;
  compact?: boolean;
  onAsk: (question: string) => void;
}

/** A shortcut sends its displayed question with the same trip context as a typed message. */
export function QuickQuestions({ item, day, located, disabled, compact, onAsk }: Props) {
  const { trip, tripId } = useTrip();
  const { view } = useView(tripId);
  const questions: Question[] = [
    firstQuestion(view, item, day, located),
    {
      icon: "food",
      label: located ? "Near me" : "Food",
      text: located ? "Where can I eat near me right now?" : item ? "Where can we eat near this stop?" : "Where can we eat along our route?",
    },
    {
      icon: "compass",
      label: "Free time",
      text: item ? "What else is worth doing near this stop?" : day ? "What could we do between stops that day?" : "What could we fit in before our next stop?",
    },
  ];
  if (compact) {
    return (
      <div role="group" aria-label="Quick questions" className="mb-2 grid grid-cols-3 gap-1.5">
        {questions.map(({ icon, label, text }) => (
          <button key={icon} type="button" disabled={disabled} title={text} aria-label={`${label}. ${text}`} onClick={() => onAsk(text)}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-sunken px-1 text-sm leading-tight font-semibold text-ink hover:bg-accent-soft disabled:opacity-50">
            <Icon name={icon} className="hidden size-4 text-accent min-[380px]:block" />{label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <section aria-label="Suggested questions" className="mx-auto w-full max-w-lg py-3 sm:py-7">
      <h3 className="display-heading text-3xl leading-tight text-balance sm:text-4xl">{item?.title ?? trip.name}</h3>
      {day && <p className="mt-1 text-base text-muted">{formatDay(day)}</p>}
      <div className="mt-6 divide-y divide-line border-y border-line">
        {questions.map(({ icon, text }) => (
          <button key={icon} type="button" disabled={disabled} onClick={() => onAsk(text)}
            className="flex min-h-16 w-full items-center gap-3 py-3 text-left text-base leading-snug font-semibold hover:bg-sunken disabled:opacity-50 sm:gap-4 sm:text-lg">
            <Icon name={icon} className="size-5 text-accent" />
            <span className="min-w-0 flex-1">{text}</span>
            <Icon name="send" className="size-4 text-muted" />
          </button>
        ))}
      </div>
    </section>
  );
}
