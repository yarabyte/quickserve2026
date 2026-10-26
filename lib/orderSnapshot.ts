import { kvGet, kvSet } from "@/lib/auth/kvStore";

export type OrderLineSnapshot = {
  name: string;
  quantity: number;
  price: number;
  note?: string;
  image: string;
  dishId?: string;
};

export type OrderSnapshot = {
  orderId: string;
  restaurantId: string;
  restaurantName: string;
  items: OrderLineSnapshot[];
  image?: string;
};

function key(accountId: string) {
  return `qs_order_snapshots_${accountId}`;
}

export async function loadOrderSnapshots(
  accountId: string
): Promise<OrderSnapshot[]> {
  const raw = await kvGet(key(accountId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as OrderSnapshot[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveOrderSnapshot(
  accountId: string,
  snapshot: OrderSnapshot
): Promise<void> {
  const prev = await loadOrderSnapshots(accountId);
  const next = [
    snapshot,
    ...prev.filter((s) => s.orderId !== snapshot.orderId),
  ].slice(0, 40);
  await kvSet(key(accountId), JSON.stringify(next));
}

export function findOrderSnapshot(
  snapshots: OrderSnapshot[],
  orderId: string
): OrderSnapshot | undefined {
  return snapshots.find((s) => s.orderId === orderId);
}

function lastOrderKey(accountId: string) {
  return `qs_last_order_id_${accountId}`;
}

export async function saveLastOrderId(accountId: string, orderId: string) {
  await kvSet(lastOrderKey(accountId), orderId);
}

export async function loadLastOrderId(accountId: string) {
  const value = await kvGet(lastOrderKey(accountId));
  return value?.trim() || null;
}
