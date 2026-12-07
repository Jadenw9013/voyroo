/*
 * The look of an action used on the move (Directions, Call, Copy, Show to
 * driver): 56px tall, a word and an icon. Kept outside the client kit so the
 * server-drawn viewing page renders the same buttons as links.
 */
/**
 * For actions in a wrapping row: they share a line in equal widths, and an
 * action whose label won't fit beside another takes the whole line, so a
 * narrow phone gets a tidy column instead of ragged pills.
 */
export const actionFill = "grow basis-36 justify-center whitespace-nowrap";

export function actionClass(tone: "default" | "ticket" = "default"): string {
  return `inline-flex min-h-14 shrink-0 items-center gap-2 rounded-full px-5 text-base font-semibold ${
    tone === "ticket" ? "bg-on-ticket text-ticket" : "border border-line bg-surface text-ink hover:bg-sunken"
  }`;
}
