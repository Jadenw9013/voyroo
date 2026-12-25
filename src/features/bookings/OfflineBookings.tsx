"use client";

import { useTrip } from "@/client/store";
import { calendarFile } from "@/domain/calendar";
import { offlineBookings } from "@/domain/offlineBookings";
import { BookingAction } from "./BookingAction";

export function OfflineBookings({ calendar = false }: { calendar?: boolean }) {
  const { trip, notify } = useTrip();
  function download() {
    const content = calendar ? calendarFile(trip, Date.now()) : offlineBookings(trip, new Date().toLocaleString());
    const url = URL.createObjectURL(new Blob([content], { type: calendar ? "text/calendar;charset=utf-8" : "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = calendar ? `${trip.id}-itinerary.ics` : `${trip.id}-bookings.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    notify(calendar ? "Calendar file downloaded. Import it into your calendar app." : "Booking copy downloaded. Open it from Downloads or Files without Wi-Fi.");
  }
  if (calendar) return <BookingAction icon="today" title="Export to calendar" description="Download a one-time calendar file. Optional and canceled plans stay out." onClick={download} />;
  return (
    <BookingAction
      icon="offline"
      title="Save bookings offline"
      description="Save a private itinerary with addresses and booking codes. Download again after changes."
      onClick={download}
    />
  );
}
