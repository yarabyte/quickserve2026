import { mergeTrips } from "@/lib/courier/trips";
import type { LocalTrip } from "@/lib/courier/types";

const trip = (over: Partial<LocalTrip>): LocalTrip => ({
  id: "x",
  missionId: "x",
  orderIds: [],
  restaurantName: "Resto",
  address: "",
  status: "completed",
  endedAt: "2026-12-15T10:00:00Z",
  ...over,
});

describe("mergeTrips", () => {
  it("shows one row per order when the phone and the server both know it", () => {
    const local = trip({
      id: "MIS-1",
      missionId: "MIS-1",
      orderIds: ["ORD-1"],
      fare: 1500,
      tip: 200,
      status: "completed",
    });
    const remote = trip({
      id: "ORD-1",
      missionId: "ORD-1",
      orderIds: ["ORD-1"],
      fare: 9800, // what the customer paid, not the courier's fare
      status: "failed",
      orderStatus: "DELIVERY_FAILED",
    });
    const merged = mergeTrips([local], [remote]);
    expect(merged).toHaveLength(1);
    expect(merged[0].status).toBe("failed");
    expect(merged[0].orderStatus).toBe("DELIVERY_FAILED");
    expect(merged[0].fare).toBe(1500);
    expect(merged[0].tip).toBe(200);
  });

  it("keeps rows of different orders and sorts the newest first", () => {
    const merged = mergeTrips(
      [trip({ id: "MIS-1", orderIds: ["A"], endedAt: "2026-12-14T10:00:00Z" })],
      [trip({ id: "B", orderIds: ["B"], endedAt: "2026-12-15T10:00:00Z" })]
    );
    expect(merged.map((t) => t.orderIds[0])).toEqual(["B", "A"]);
  });

  it("takes the server's restaurant name when the phone only had a placeholder", () => {
    const merged = mergeTrips(
      [trip({ id: "MIS-1", orderIds: ["A"], restaurantName: "Course" })],
      [trip({ id: "A", orderIds: ["A"], restaurantName: "Chez Wou" })]
    );
    expect(merged[0].restaurantName).toBe("Chez Wou");
  });
});
