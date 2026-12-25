"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useTrip } from "@/client/store";
import { Icon } from "@/ui/Icon";
const Organizer = dynamic(() => import("./Organizer").then((m) => m.Organizer));

export function ResponseLink() {
  const { passcodeAccess, online } = useTrip();
  const [open, setOpen] = useState(false);
  if (passcodeAccess !== "owner") return null;
  return (
    <>
      <button
        type="button"
        className="flex min-h-11 items-center gap-2 text-left font-semibold text-accent"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name="share" />
        Group proposal &amp; responses{!online && " · Online only"}
        <Icon name="chevronRight" className="size-4" />
      </button>
      {open && <Organizer onClose={() => setOpen(false)} />}
    </>
  );
}
