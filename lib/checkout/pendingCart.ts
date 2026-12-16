import type { OrderStatus } from "@/lib/api/orders";
import { orderStatusRank } from "@/lib/orderStatus";

/** Paid (or beyond): the cart can be emptied. */
export function isPaidStatus(status: OrderStatus | string): boolean {
  return status !== "CANCELLED" && status !== "DRAFT" && orderStatusRank(status) >= orderStatusRank("PAID");
}

/**
 * Checkout keeps the cart while a non-cash payment is still pending and
 * remembers which order it belongs to. The confirmation screens empty it
 * once that order is paid.
 */
let pendingOrderId: string | null = null;

export function markCartPending(orderId: string) {
  pendingOrderId = orderId;
}

export function cartPendingFor(orderId: string) {
  return pendingOrderId === orderId;
}

export function resetPendingCart() {
  pendingOrderId = null;
}

/** Returns true when the cart was cleared. */
export function settlePendingCart(
  orderId: string,
  status: OrderStatus | string,
  clear: () => void
): boolean {
  if (pendingOrderId !== orderId || !isPaidStatus(status)) return false;
  pendingOrderId = null;
  clear();
  return true;
}
