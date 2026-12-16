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

type Patchable = { orderId: string; status: OrderStatus | string };

/**
 * Applies a patch to the remembered "last order". It only touches the order it
 * was meant for (the order screen can show an older order from the history) and
 * never moves the status backwards (a slow answer must not undo a newer one).
 */
export function mergeOrderPatch<T extends Patchable>(
  prev: T | null,
  patch: Partial<T>,
  orderId?: string
): T | null {
  if (!prev) return prev;
  if (orderId !== undefined && prev.orderId !== orderId) return prev;
  if (patch.status !== undefined && !shouldApplyStatus(prev.status, patch.status)) {
    const { status: _ignored, ...rest } = patch;
    void _ignored;
    return { ...prev, ...rest } as T;
  }
  return { ...prev, ...patch };
}
