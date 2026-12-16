import type { CourierCash, CourierEarnings } from "@/lib/api/courier";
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

export type CourierTotals = {
  gains: number;
  cashHeld: number;
  /** "server" when the figures come from the API, "local" when it was unreachable. */
  source: "server" | "local";
};

/**
 * One place for the money shown on Home and Gains.
 *
 * The trip list is hydrated from GET /v1/orders, so completed deliveries are
 * already inside the server totals. Adding the local sum on top counted them
 * twice and made the two screens disagree. Local trips are only added in dev
 * builds (their TEST missions never reach the server) or as an offline
 * fallback when the server figures are missing.
 */
export function courierTotals(input: {
  earnings: Pick<CourierEarnings, "delivered_total" | "cash_balance"> | null | undefined;
  cash: Pick<CourierCash, "cash_balance"> | null | undefined;
  trips: LocalTrip[];
  includeLocal?: boolean;
}): CourierTotals {
  const local = localEarningsFromTrips(input.trips);
  const includeLocal = input.includeLocal ?? __DEV__;
  const { earnings, cash } = input;
  if (!earnings) {
    return {
      gains: local.gains,
      cashHeld: cash?.cash_balance ?? local.cash,
      source: "local",
    };
  }
  return {
    gains: earnings.delivered_total + (includeLocal ? local.gains : 0),
    cashHeld: (earnings.cash_balance ?? cash?.cash_balance ?? 0) + (includeLocal ? local.cash : 0),
    source: "server",
  };
}
