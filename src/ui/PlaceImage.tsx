"use client";

import { useState, type ComponentProps } from "react";
import { Icon, type IconName } from "./Icon";

/** Keep the label and layout intact if a verified image is unavailable or a link expires. */
export function PlaceImage({
  src,
  fallback,
  ...props
}: Omit<ComponentProps<"img">, "src" | "alt"> & { src: string; fallback?: IconName }) {
  const [missing, setMissing] = useState("");
  if (!src || missing === src)
    return fallback ? (
      <span
        aria-hidden="true"
        className={(props.className ?? "") + " flex items-center justify-center bg-accent-soft text-accent"}
      >
        <Icon name={fallback} className="size-8 max-h-[55%] max-w-[55%]" />
      </span>
    ) : null;
  // Session-bound photos must go straight to the same-origin route.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} src={src} alt="" referrerPolicy="no-referrer" onError={() => setMissing(src)} />;
}
