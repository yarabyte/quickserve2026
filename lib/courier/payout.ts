import type { LocalTrip } from "@/lib/courier/types";

export function courierPayout(input: {
  tip?: number;
  delivery_fee?: number;
  total_charged?: number;
}) {
  const tip = Math.max(0, input.tip ?? 0);
  const delivery = Math.max(0, input.delivery_fee ?? 0);
  if (tip > 0 || delivery > 0) return tip + delivery;
  return Math.max(0, input.total_charged ?? 0);
}

export function localEarningsFromTrips(trips: LocalTrip[]) {
  const done = trips.filter((trip) => trip.status === "completed");
  return {
    courses: done.length,
    gains: done.reduce((sum, trip) => sum + (trip.fare ?? 0), 0),
    tips: done.reduce((sum, trip) => sum + (trip.tip ?? 0), 0),
    cash: done
      .filter((trip) => trip.paymentMethod === "cash")
      .reduce((sum, trip) => sum + (trip.collected ?? trip.fare ?? 0), 0),
  };
}
