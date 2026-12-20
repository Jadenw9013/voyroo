/*
 * The look of an action used on the move (Directions, Call, Copy, Show to
 * driver): 56px tall, a word and an icon. Kept outside the client kit so the
 * server-drawn viewing page renders the same buttons as links.
 */
export function actionClass(tone: "default" | "ticket" = "default"): string {
  return `inline-flex min-h-14 max-w-full items-center gap-2 rounded-md px-4 text-base font-semibold wrap-anywhere ${
    tone === "ticket" ? "bg-on-ticket text-ticket" : "border border-line-strong text-ink hover:bg-sunken"
  }`;
}
