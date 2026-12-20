"use client";

import { useId } from "react";
import { Icon, type IconName } from "@/ui/Icon";

export function BookingAction({ icon, title, description, onClick }: { icon: IconName; title: string; description: string; onClick: () => void }) {
  const id = useId();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      className="grid h-full w-full grid-cols-[2.5rem_minmax(0,1fr)_1.25rem] items-start gap-3 px-2 py-4 text-left hover:bg-sunken focus-visible:-outline-offset-3 @[42rem]:px-4 @[42rem]:py-5"
    >
      <span className="flex size-10 items-center justify-center rounded-sm border border-line bg-surface text-ink">
        <Icon name={icon} className="size-5" />
      </span>
      <span className="min-w-0">
        <span id={`${id}-title`} className="block text-lg leading-snug font-bold">{title}</span>
        <span id={`${id}-description`} className="mt-1 block text-base leading-relaxed text-muted">{description}</span>
      </span>
      <Icon name="chevronRight" className="mt-1 size-5 text-muted" />
    </button>
  );
}
