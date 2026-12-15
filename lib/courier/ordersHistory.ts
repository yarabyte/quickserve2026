import { listOrders, type OrderListItem, type OrderStatus } from "@/lib/api/orders";
import type { LocalTrip } from "@/lib/courier/types";

export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  "COURIER_ASSIGNED",
  "AT_RESTAURANT",
  "READY",
  "PICKED_UP",
  "DELIVERING",
  "AT_CLIENT",
];

export const COMPLETED_ORDER_STATUSES: OrderStatus[] = ["DELIVERED"];

export const FAILED_ORDER_STATUSES: OrderStatus[] = [
  "DELIVERY_FAILED",
  "CANCELLED",
];

function tripStatusFromOrder(status: OrderStatus): LocalTrip["status"] {
  if (status === "DELIVERED") return "completed";
  if (status === "DELIVERY_FAILED") return "failed";
  if (status === "CANCELLED") return "cancelled";
  if (ACTIVE_ORDER_STATUSES.includes(status)) return "active";
  return "failed";
}

export function orderListItemToTrip(item: OrderListItem): LocalTrip {
  return {
    id: item.id,
    missionId: item.id,
    orderIds: [item.id],
    restaurantName: item.restaurant_name || "Restaurant",
    address: "",
    fare: item.total_charged,
    paymentMethod: item.payment_method,
    status: tripStatusFromOrder(item.status),
    endedAt: item.delivered_at || item.created_at,
    orderStatus: item.status,
  };
}

async function listByStatuses(
  statuses: OrderStatus[],
  limit = 20
): Promise<OrderListItem[]> {
  const pages = await Promise.all(
    statuses.map((status) =>
      listOrders({ status, limit })
        .then((page) => page.items ?? [])
        .catch(() => [] as OrderListItem[])
    )
  );
  const byId = new Map<string, OrderListItem>();
  for (const items of pages) {
    for (const item of items) {
      if (item?.id) byId.set(item.id, item);
    }
  }
  return [...byId.values()].sort((a, b) => {
    const ta = a.created_at ? Date.parse(a.created_at) : 0;
    const tb = b.created_at ? Date.parse(b.created_at) : 0;
    return tb - ta;
  });
}

/** Hydrate Courses from GET /v1/orders (courier token → courier's trips). */
export async function fetchCourierOrdersHistory(): Promise<{
  active: LocalTrip[];
  history: LocalTrip[];
}> {
  const [activeItems, delivered, failed] = await Promise.all([
    listByStatuses(ACTIVE_ORDER_STATUSES, 20),
    listByStatuses(COMPLETED_ORDER_STATUSES, 20),
    listByStatuses(FAILED_ORDER_STATUSES, 20),
  ]);

  const active = activeItems.map(orderListItemToTrip);
  const history = [...delivered, ...failed]
    .map(orderListItemToTrip)
    .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt));

  return { active, history };
}
