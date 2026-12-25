"use client";

import { useState } from "react";
import { btn, field } from "@/ui/kit";
import { Icon } from "@/ui/Icon";

export function CopyAction({
  text,
  label,
  native,
  primary,
}: {
  text: string;
  label: string;
  native?: boolean;
  primary?: boolean;
}) {
  const [feedback, setFeedback] = useState<"manual" | "copied" | "shared" | null>(null);
  async function copy() {
    setFeedback(null);
    if (native && navigator.share) {
      try {
        await navigator.share({ text });
        setFeedback("shared");
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("copied");
    } catch {
      setFeedback("manual");
    }
  }
  return (
    <div className="min-w-0">
      <button type="button" onClick={copy} className={primary ? btn.primary : btn.secondary}>
        <Icon name={native ? "share" : "copy"} className="size-4" />
        {label}
      </button>
      <div role="status" className="text-sm font-semibold text-accent">
        {feedback === "copied"
          ? "Copied"
          : feedback === "shared"
            ? "Shared"
            : feedback === "manual"
              ? "Select and copy below."
              : null}
      </div>
      {feedback === "manual" && (
        <textarea
          className={field + " min-h-24"}
          aria-label={"Text for " + label}
          readOnly
          value={text}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
