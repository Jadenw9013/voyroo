"use client";
import { Icon } from "@/ui/Icon";

export function PrintTrip() {
  return (
    <button type="button" className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-ink underline-offset-4 hover:underline" onClick={() => window.print()}>
      <Icon name="plan" className="size-5" />
      Print itinerary
    </button>
  );
}
