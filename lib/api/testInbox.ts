import Constants from "expo-constants";
import { Platform } from "react-native";
import type { Order, OrderListItem } from "@/lib/api/orders";
import type { RestaurantOrder } from "@/lib/api/restaurantPartner";

function parseHostPort(raw: string | undefined | null) {
  if (!raw) return { host: "", port: "" };
  const stripped = raw.replace(/^[a-z]+:\/\//i, "").split("/")[0];
  const [host, port] = stripped.split(":");
  return { host: host || "", port: port || "" };
}

function inboxUrls() {
  const urls: string[] = [];
  const seen = new Set<string>();
  const lanPort = process.env.EXPO_PUBLIC_TEST_INBOX_PORT || "8788";
  const add = (host: string, port: string) => {
    if (!host || !port) return;
    const url = `http://${host}:${port}/__test/orders`;
    if (seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  };

  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.linkingUri ||
    "";
  const metro = parseHostPort(hostUri);
  const lanHost =
    metro.host && metro.host !== "localhost" && metro.host !== "127.0.0.1"
      ? metro.host
      : "";

  if (lanHost) add(lanHost, lanPort);
  add("127.0.0.1", lanPort);
  if (lanHost) add(lanHost, "8787");
  add("127.0.0.1", "8787");
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const origin = window.location?.origin;
    if (origin) {
      const url = `${origin}/__test/orders`;
      if (!seen.has(url)) {
        seen.add(url);
        urls.push(url);
      }
    }
  }

  return urls;
}

async function fetchWithTimeout(url: string, init: RequestInit, ms = 1500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function asInboxItems(orders: Array<RestaurantOrder | Order | OrderListItem>) {
  return orders.filter(
    (order) => !!order?.id && !!order.status && order.status !== "DRAFT"
  );
}

export function inboxItemFromOrder(
  order: Order | OrderListItem | RestaurantOrder
): RestaurantOrder {
  return {
    id: order.id,
    status: order.status,
    restaurant_id:
      "restaurant_id" in order ? order.restaurant_id : undefined,
    total_charged:
      "total_charged" in order ? order.total_charged : undefined,
    item_count: "item_count" in order ? order.item_count : undefined,
    created_at: "created_at" in order ? order.created_at : undefined,
    dropoff_address:
      "dropoff_address" in order ? order.dropoff_address : undefined,
    dropoff_lat: "dropoff_lat" in order ? order.dropoff_lat : undefined,
    dropoff_lng: "dropoff_lng" in order ? order.dropoff_lng : undefined,
    dropoff_notes:
      "dropoff_notes" in order ? order.dropoff_notes : undefined,
    courier_lat: "courier_lat" in order ? order.courier_lat : undefined,
    courier_lng: "courier_lng" in order ? order.courier_lng : undefined,
    courier_ts: "courier_ts" in order ? order.courier_ts : undefined,
    payment_method:
      "payment_method" in order ? order.payment_method : undefined,
    tip: "tip" in order ? order.tip : undefined,
    delivery_fee: "delivery_fee" in order ? order.delivery_fee : undefined,
    items: "items" in order && Array.isArray(order.items) ? order.items : [],
  };
}

export async function publishTestInbox(
  orders: Array<RestaurantOrder | Order | OrderListItem>
) {
  if (!__DEV__) return false;
  const items = asInboxItems(orders.map(inboxItemFromOrder));
  if (!items.length) return false;
  const body = JSON.stringify({ items });
  const urls = inboxUrls();
  const results = await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetchWithTimeout(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
          },
          body,
        });
        return res.ok;
      } catch {
        return false;
      }
    })
  );
  const ok = results.some(Boolean);
  if (__DEV__ && !ok) {
    console.warn("[test-inbox] publish failed", urls);
  }
  return ok;
}

export async function fetchTestInbox(): Promise<RestaurantOrder[]> {
  if (!__DEV__) return [];
  const urls = inboxUrls();
  let sawEmpty = false;
  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(url, {
        headers: { accept: "application/json" },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { items?: RestaurantOrder[] };
      if (!Array.isArray(data.items)) continue;
      const items = data.items.filter((order) => order?.id);
      if (items.length) return items;
      sawEmpty = true;
    } catch {
      // try next host
    }
  }
  if (__DEV__ && !sawEmpty) {
    console.warn("[test-inbox] unreachable", urls);
  }
  return [];
}
