import type { LocalTrip } from "@/lib/courier/types";

/** A trip is the delivery of an order: the local copy is keyed by mission id,
 * the server copy by order id. Both point at the same first order. */
function tripKey(trip: LocalTrip): string {
  return trip.orderIds?.[0] || trip.id;
}

/**
 * Merges the trips saved on the phone with the history the server returns,
 * one row per order. The server decides the status; the phone keeps what only
 * it knows (the courier's fare and tip from the offer, the cash collected).
 */
export function mergeTrips(local: LocalTrip[], remote: LocalTrip[]): LocalTrip[] {
  const byKey = new Map<string, LocalTrip>();
  for (const trip of local) byKey.set(tripKey(trip), trip);
  for (const trip of remote) {
    const key = tripKey(trip);
    const mine = byKey.get(key);
    if (!mine) {
      byKey.set(key, trip);
      continue;
    }
    byKey.set(key, {
      ...mine,
      status: trip.status,
      orderStatus: trip.orderStatus ?? mine.orderStatus,
      restaurantName:
        mine.restaurantName && mine.restaurantName !== "Course"
          ? mine.restaurantName
          : trip.restaurantName,
      paymentMethod: mine.paymentMethod ?? trip.paymentMethod,
      endedAt: trip.endedAt || mine.endedAt,
    });
  }
  return [...byKey.values()].sort(
    (a, b) => (Date.parse(b.endedAt) || 0) - (Date.parse(a.endedAt) || 0)
  );
}
