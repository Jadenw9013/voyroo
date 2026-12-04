"use client";

import { useId } from "react";
import { useTrip } from "@/client/store";
import { Icon } from "@/ui/Icon";
import { ChangePasscode } from "./ChangePasscode";
import { CopyPasscode } from "./CopyPasscode";

export function TripPasscode() {
  const { passcodeAccess } = useTrip();
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="rounded-2xl border border-line bg-accent-soft p-4">
      <h3 id={heading} className="flex items-center gap-2 text-lg font-bold">
        <Icon name="lock" className="size-5 shrink-0 text-accent" />
        Trip passcode
      </h3>
      <p className="mt-1 text-sm text-ink">
        {passcodeAccess === "owner"
          ? "Copy the passcode to send to new members."
          : passcodeAccess === "current-passcode"
            ? <><strong>Current code unavailable to copy.</strong> Changing it requires the current code.</>
            : "Sign in with the Google account that created this trip to copy or change the passcode."}
      </p>
      {passcodeAccess !== "member" && (
        <div className="mt-3 flex flex-wrap items-start gap-2">
          {passcodeAccess === "owner" && <CopyPasscode primary />}
          <ChangePasscode primary={passcodeAccess === "current-passcode"} />
        </div>
      )}
    </section>
  );
}
