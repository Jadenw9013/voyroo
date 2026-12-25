"use client";

import { useTrip } from "@/client/store";
import { ImportItinerary } from "../import/ImportItinerary";

export function PastePlan({ onClose }: { onClose: () => void }) {
  const { trip, me, apply } = useTrip();
  return <ImportItinerary onClose={onClose} trip={trip} initialName={me} apply={apply} />;
}
