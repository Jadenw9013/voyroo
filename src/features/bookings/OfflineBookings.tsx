"use client";

import { useTrip } from "@/client/store";
import { offlineBookings } from "@/domain/offlineBookings";
import { BookingAction } from "./BookingAction";

export function OfflineBookings() {
  const { trip, notify } = useTrip();
  function download() {
    const url = URL.createObjectURL(new Blob([offlineBookings(trip, new Date().toLocaleString())], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${trip.id}-bookings.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    notify("Booking copy downloaded. Open it from Downloads or Files without Wi-Fi.");
  }
  return (
    <BookingAction
      icon="offline"
      title="Save bookings offline"
      description="Download your dates, addresses, and confirmations. Save a fresh copy after changes."
      onClick={download}
    />
  );
}
