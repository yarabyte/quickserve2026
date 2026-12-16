import { courierTotals, localEarningsFromTrips } from "@/lib/courier/payout";
import { missionStatusLabel } from "@/lib/courier/missionLabel";
import { formatAmount, formatPrice } from "@/lib/format";
import type { LocalTrip } from "@/lib/courier/types";

const trip = (over: Partial<LocalTrip>): LocalTrip => ({
  id: "t1",
  missionId: "m1",
  orderIds: ["o1"],
  restaurantName: "Chez Mama",
  address: "Bastos",
  status: "completed",
  endedAt: "2026-12-15T10:00:00Z",
  ...over,
});

const trips = [
  trip({ id: "a", fare: 1500, paymentMethod: "cash", collected: 4000 }),
  trip({ id: "b", fare: 2500, paymentMethod: "card" }),
  trip({ id: "c", fare: 900, status: "cancelled" }),
];
const earnings = { delivered_total: 87800, cash_balance: 18500 };
const cash = { cash_balance: 18500 };

describe("courierTotals", () => {
  it("does not add local trips on top of the server totals in production", () => {
    const t = courierTotals({ earnings, cash, trips, includeLocal: false });
    expect(t).toEqual({ gains: 87800, cashHeld: 18500, source: "server" });
  });

  it("adds local trips in dev builds, where TEST missions never reach the server", () => {
    const t = courierTotals({ earnings, cash, trips, includeLocal: true });
    expect(t.gains).toBe(87800 + 4000);
    expect(t.cashHeld).toBe(18500 + 4000);
  });

  it("falls back to local figures, flagged as such, when the server gave none", () => {
    const t = courierTotals({ earnings: null, cash: null, trips, includeLocal: false });
    expect(t).toEqual({ gains: 4000, cashHeld: 4000, source: "local" });
  });

  it("prefers the cash endpoint over local trips when only earnings is missing", () => {
    const t = courierTotals({ earnings: undefined, cash, trips, includeLocal: false });
    expect(t.cashHeld).toBe(18500);
    expect(t.source).toBe("local");
  });

  it("ignores trips that did not complete", () => {
    expect(localEarningsFromTrips(trips).courses).toBe(2);
  });
});

describe("formatAmount / formatPrice", () => {
  it("groups thousands with no-break spaces", () => {
    expect(formatAmount(87800)).toBe("87 800");
    expect(formatAmount(1234567)).toBe("1 234 567");
    expect(formatAmount(999)).toBe("999");
    expect(formatAmount(0)).toBe("0");
  });

  it("keeps the currency attached to the figure", () => {
    expect(formatPrice(87800)).toBe("87 800 XAF");
    expect(formatPrice(87800)).not.toContain(" ");
  });

  it("rounds, handles negatives and survives bad input", () => {
    expect(formatAmount(1499.6)).toBe("1 500");
    expect(formatAmount(-2500)).toBe("−2 500");
    expect(formatAmount(Number.NaN)).toBe("0");
  });
});

describe("missionStatusLabel", () => {
  it("never leaks the raw API value", () => {
    for (const s of ["to_pickup", "at_restaurant", "delivering", "near_client", "at_client", "whatever"]) {
      expect(missionStatusLabel(s)).not.toMatch(/_/);
    }
    expect(missionStatusLabel("to_pickup")).toBe("En route vers le restaurant");
    expect(missionStatusLabel(undefined)).toBe("Course en cours");
  });
});

describe("formatDateFr", () => {
  const { formatDateFr } = require("@/lib/format");
  it("writes the day, the French month and the year", () => {
    expect(formatDateFr("2026-12-15T12:00:00")).toBe("15 décembre 2026");
    expect(formatDateFr("2027-02-01T09:30:00")).toBe("1 février 2027");
  });
  it("returns an empty string for a missing or unreadable date", () => {
    expect(formatDateFr(undefined)).toBe("");
    expect(formatDateFr("not a date")).toBe("");
  });
});
