import { isChatWindow } from "@/lib/chat/availability";

describe("isChatWindow", () => {
  it("is open from the courier assignment to the handover", () => {
    for (const s of ["COURIER_ASSIGNED", "AT_RESTAURANT", "PICKED_UP", "DELIVERING", "AT_CLIENT"]) {
      expect(isChatWindow(s)).toBe(true);
    }
  });

  it("is closed before a courier exists and after the delivery ended", () => {
    for (const s of ["DRAFT", "PAYMENT_PENDING", "PAID", "ACCEPTED", "PREPARING", "READY", "DELIVERED", "DELIVERY_FAILED", "CANCELLED", "", undefined, null]) {
      expect(isChatWindow(s as string | null | undefined)).toBe(false);
    }
  });
});
