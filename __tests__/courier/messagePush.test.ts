import type { Mission } from "@/lib/api/courier";
import { shouldOpenChat } from "@/lib/courier/messagePush";

const mission = (status: string, order_ids = ["ORD-1"]) => ({ id: "M1", status, order_ids }) as unknown as Mission;

describe("shouldOpenChat", () => {
  it("opens the chat on the tap of a message about the mission's order", () => {
    expect(shouldOpenChat({ kind: "message", orderId: "ORD-1" }, true, mission("delivering"))).toBe(true);
    expect(shouldOpenChat({ kind: "message" }, true, mission("to_pickup"))).toBe(true);
  });

  it("never moves the screen when the notification only arrives", () => {
    expect(shouldOpenChat({ kind: "message", orderId: "ORD-1" }, false, mission("delivering"))).toBe(false);
  });

  it("ignores a message for another order, or when no mission is active", () => {
    expect(shouldOpenChat({ kind: "message", orderId: "ORD-9" }, true, mission("delivering"))).toBe(false);
    expect(shouldOpenChat({ kind: "message", orderId: "ORD-1" }, true, null)).toBe(false);
    for (const done of ["completed", "failed", "cancelled"]) {
      expect(shouldOpenChat({ kind: "message", orderId: "ORD-1" }, true, mission(done))).toBe(false);
    }
  });

  it("ignores every other kind of notification", () => {
    expect(shouldOpenChat({ kind: "offer", orderId: "ORD-1" }, true, mission("delivering"))).toBe(false);
  });
});
