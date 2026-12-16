import { shouldApplyStatus, mergeOrderPatch } from "@/lib/checkout/statusGuard";
import { isPaidStatus, markCartPending, settlePendingCart, resetPendingCart } from "@/lib/checkout/pendingCart";
import { isSafeRedirectUrl } from "@/lib/checkout/safeUrl";

describe("shouldApplyStatus", () => {
  it("accepts equal or higher rank", () => {
    expect(shouldApplyStatus(null, "PAID")).toBe(true);
    expect(shouldApplyStatus("PAID", "PAID")).toBe(true);
    expect(shouldApplyStatus("PAYMENT_PENDING", "PAID")).toBe(true);
    expect(shouldApplyStatus("PREPARING", "DELIVERING")).toBe(true);
  });
  it("rejects an older, lower-rank reply", () => {
    expect(shouldApplyStatus("DELIVERING", "PREPARING")).toBe(false);
    expect(shouldApplyStatus("PAID", "PAYMENT_PENDING")).toBe(false);
    expect(shouldApplyStatus("DELIVERED", "DELIVERING")).toBe(false);
  });
  it("always accepts a cancellation, except over a finished delivery", () => {
    expect(shouldApplyStatus("PAID", "CANCELLED")).toBe(true);
    expect(shouldApplyStatus("PAYMENT_PENDING", "CANCELLED")).toBe(true);
    expect(shouldApplyStatus("DELIVERED", "CANCELLED")).toBe(false);
  });
  it("never leaves CANCELLED for a live status", () => {
    expect(shouldApplyStatus("CANCELLED", "PAYMENT_PENDING")).toBe(false);
  });
});

describe("pending cart", () => {
  beforeEach(() => resetPendingCart());
  it("isPaidStatus", () => {
    expect(isPaidStatus("PAYMENT_PENDING")).toBe(false);
    expect(isPaidStatus("DRAFT")).toBe(false);
    expect(isPaidStatus("CANCELLED")).toBe(false);
    expect(isPaidStatus("PAID")).toBe(true);
    expect(isPaidStatus("DELIVERING")).toBe(true);
  });
  it("clears the cart once, only for the marked order, only when paid", () => {
    const clear = jest.fn();
    markCartPending("ORD-1");
    expect(settlePendingCart("ORD-1", "PAYMENT_PENDING", clear)).toBe(false);
    expect(settlePendingCart("ORD-2", "PAID", clear)).toBe(false);
    expect(clear).not.toHaveBeenCalled();
    expect(settlePendingCart("ORD-1", "PAID", clear)).toBe(true);
    expect(settlePendingCart("ORD-1", "PAID", clear)).toBe(false);
    expect(clear).toHaveBeenCalledTimes(1);
  });
});

describe("isSafeRedirectUrl", () => {
  it("accepts https only", () => {
    expect(isSafeRedirectUrl("https://pay.example.com/x?y=1")).toBe(true);
    expect(isSafeRedirectUrl("http://pay.example.com")).toBe(false);
    expect(isSafeRedirectUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeRedirectUrl("tel:+237670000000")).toBe(false);
    expect(isSafeRedirectUrl("quickserve://order/1")).toBe(false);
    expect(isSafeRedirectUrl("https://good.com@evil.com/")).toBe(false);
    expect(isSafeRedirectUrl("https://")).toBe(false);
    expect(isSafeRedirectUrl("https://a.com/ b")).toBe(false);
    expect(isSafeRedirectUrl(undefined)).toBe(false);
  });
});

describe("mergeOrderPatch", () => {
  type O = { orderId: string; status: string; total: number };
  const last: O = { orderId: "O-NEW", status: "PAID", total: 4600 };

  it("ignores a patch aimed at another order (an old one opened from the history)", () => {
    expect(mergeOrderPatch(last, { status: "DELIVERED" }, "O-OLD")).toBe(last);
  });

  it("applies a patch aimed at the remembered order", () => {
    expect(mergeOrderPatch(last, { status: "ACCEPTED" }, "O-NEW")?.status).toBe("ACCEPTED");
  });

  it("never moves the status backwards, but keeps the other fields of the patch", () => {
    const later: O = { ...last, status: "PREPARING" };
    const out = mergeOrderPatch(later, { status: "PAID", total: 5000 }, "O-NEW");
    expect(out?.status).toBe("PREPARING");
    expect(out?.total).toBe(5000);
  });

  it("still lets a cancellation through, and tolerates no previous order", () => {
    expect(mergeOrderPatch(last, { status: "CANCELLED" }, "O-NEW")?.status).toBe("CANCELLED");
    expect(mergeOrderPatch<O>(null, { status: "PAID" }, "O-NEW")).toBeNull();
  });

  it("without an order id it behaves like the old merge (still guarded on status)", () => {
    expect(mergeOrderPatch(last, { total: 1 })?.total).toBe(1);
  });
});
