import type { OrderStatus } from "@/lib/api/orders";
import { orderStatusRank } from "@/lib/orderStatus";

/**
 * Should a polled status replace the one we already show? Rejects older
 * (lower-rank) responses so a slow reply cannot move an order backwards.
 * A cancellation is always accepted, except over a finished delivery.
 */
export function shouldApplyStatus(
  current: OrderStatus | string | null | undefined,
  incoming: OrderStatus | string
): boolean {
  if (!current) return true;
  if (incoming === "CANCELLED") {
    return current !== "DELIVERED" && current !== "DELIVERY_FAILED";
  }
  if (current === "CANCELLED") return false;
  return orderStatusRank(incoming) >= orderStatusRank(current);
}
