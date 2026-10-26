import { ApiError, authedRequest, authedUpload } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import type { MediaUpload } from "@/lib/api/courier";

export type RestaurantProfile = {
  id: string;
  partner_id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
  status: string;
  kyc_status: string;
  location_set: boolean;
  prep_time_sec?: number;
  accepts_cash?: boolean;
  fleet_policy?: string;
  zone_id?: string;
};

export type RestaurantKycResult = {
  restaurant_id: string;
  legal_name: string;
  status: string;
  document_refs: string[];
  submitted_at: string;
};

export type HourSlot = {
  weekday: number;
  opens_at: string;
  closes_at: string;
};

export type MenuItemPayload = {
  name: string;
  description?: string;
  price: number;
  category?: string;
  available?: boolean;
  position?: number;
  image_refs?: string[];
};

export type MenuItem = {
  id: string;
  name: string;
  description?: string;
  price: number;
  category?: string;
  available?: boolean;
  image_urls?: string[];
};

/** Own menu — public GET, no status filter (§1.2). */
export function getOwnRestaurantMenu(restaurantId: string) {
  return authedRequest<{ items: MenuItem[] }>(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu`
  );
}

export function getRestaurantProfile(restaurantId: string) {
  return authedRequest<RestaurantProfile>(
    `/restaurants/${encodeURIComponent(restaurantId)}/profile`
  );
}

export type RestaurantKycStatus = {
  restaurant_id: string;
  legal_name: string;
  status: string;
  document_refs: string[];
  submitted_at?: string;
  registration_number?: string;
  tax_id?: string;
};

/** Synthetic default before any submission: status pending, empty refs (§4). */
export function getRestaurantKyc(restaurantId: string) {
  return authedRequest<RestaurantKycStatus>(
    `/restaurants/${encodeURIComponent(restaurantId)}/kyc`
  );
}

export function uploadRestaurantKybDocument(
  restaurantId: string,
  input: { fileUri: string; mimeType: string; fileName?: string }
) {
  return authedUpload<MediaUpload>(
    `/restaurants/${encodeURIComponent(restaurantId)}/kyb/documents`,
    {
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      fileName: input.fileName,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function submitRestaurantKyc(
  restaurantId: string,
  body: {
    legal_name: string;
    registration_number: string;
    tax_id: string;
    document_refs: string[];
  }
) {
  return authedRequest<RestaurantKycResult>(
    `/restaurants/${encodeURIComponent(restaurantId)}/kyc`,
    {
      method: "POST",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function patchRestaurantLocation(
  restaurantId: string,
  body: { lat: number; lng: number; address: string }
) {
  return authedRequest<RestaurantProfile>(
    `/restaurants/${encodeURIComponent(restaurantId)}/location`,
    {
      method: "PATCH",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function putRestaurantHours(restaurantId: string, hours: HourSlot[]) {
  return authedRequest<void>(
    `/restaurants/${encodeURIComponent(restaurantId)}/hours`,
    {
      method: "PUT",
      body: { hours },
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function upsertMenuItem(
  restaurantId: string,
  itemId: string,
  body: MenuItemPayload
) {
  return authedRequest<MenuItem>(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu-items/${encodeURIComponent(itemId)}`,
    {
      method: "PUT",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function uploadRestaurantImage(
  restaurantId: string,
  input: { fileUri: string; mimeType: string; fileName?: string }
) {
  return authedUpload<MediaUpload>(
    `/restaurants/${encodeURIComponent(restaurantId)}/media/images`,
    {
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      fileName: input.fileName,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export type RestaurantOrderLine = {
  lineId?: number;
  itemId?: string;
  name: string;
  quantity: number;
  price?: number;
  note?: string;
};

export type RestaurantOrder = {
  id: string;
  status: string;
  version?: number;
  restaurant_id?: string;
  total_charged?: number;
  item_count?: number;
  created_at?: string;
  dropoff_address?: string;
  dropoff_lat?: number;
  dropoff_lng?: number;
  dropoff_notes?: string;
  courier_lat?: number;
  courier_lng?: number;
  courier_ts?: number;
  payment_method?: string;
  tip?: number;
  delivery_fee?: number;
  prep_time_sec?: number;
  acceptance_due_at?: string;
  escalation_count?: number;
  kitchen_phase?: string;
  items: RestaurantOrderLine[];
};

export type RestaurantKitchenStatus = "PREPARING" | "READY";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function normalizeOrderLine(raw: unknown): RestaurantOrderLine | null {
  const o = asRecord(raw);
  if (!o) return null;
  const name =
    asString(o.name) ?? asString(o.item_name) ?? asString(o.title);
  if (!name) return null;
  const quantity = asNumber(o.quantity) ?? asNumber(o.qty) ?? 1;
  return {
    lineId: asNumber(o.line_id) ?? (typeof o.id === "number" ? o.id : undefined),
    itemId: asString(o.item_id),
    name,
    quantity,
    price: asNumber(o.price) ?? asNumber(o.unit_price),
    note: asString(o.note) ?? asString(o.notes),
  };
}

export function normalizeRestaurantOrder(raw: unknown): RestaurantOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const nested =
    asRecord(o.order) ?? asRecord(o.data) ?? asRecord(o.ticket);
  const src = nested ?? o;
  const id =
    asString(src.id) ??
    asString(src.order_id) ??
    asString(src.orderId);
  if (!id) return null;
  const lines = Array.isArray(src.items)
    ? src.items
    : Array.isArray(o.items)
      ? o.items
      : Array.isArray(src.lines)
        ? src.lines
        : Array.isArray(o.lines)
          ? o.lines
          : [];
  return {
    id,
    status: (asString(src.status) ?? "PAID").toUpperCase(),
    version:
      asNumber(src.version) ??
      asNumber(src.order_version) ??
      asNumber(o.version),
    restaurant_id: asString(src.restaurant_id),
    total_charged:
      asNumber(src.total_charged) ??
      asNumber(src.total) ??
      asNumber(src.total_cash),
    item_count: asNumber(src.item_count) ?? asNumber(src.items_count),
    created_at: asString(src.created_at),
    dropoff_address: asString(src.dropoff_address),
    dropoff_notes: asString(src.dropoff_notes),
    payment_method: asString(src.payment_method),
    tip: asNumber(src.tip),
    delivery_fee: asNumber(src.delivery_fee),
    prep_time_sec: asNumber(src.prep_time_sec),
    acceptance_due_at:
      asString(src.acceptance_due_at) ?? asString(o.acceptance_due_at),
    escalation_count:
      asNumber(src.escalation_count) ?? asNumber(o.escalation_count),
    kitchen_phase: asString(o.kitchen_phase) ?? asString(src.kitchen_phase),
    items: lines
      .map(normalizeOrderLine)
      .filter((line): line is RestaurantOrderLine => !!line),
  };
}

function parseOrderList(raw: unknown): RestaurantOrder[] {
  const root = asRecord(raw);
  const arr = Array.isArray(raw)
    ? raw
    : Array.isArray(root?.items)
      ? root.items
      : Array.isArray(root?.orders)
        ? root.orders
        : Array.isArray(root?.tickets)
          ? root.tickets
          : [];
  return arr
    .map(normalizeRestaurantOrder)
    .filter((order): order is RestaurantOrder => !!order);
}

export function listRestaurantOrders(
  restaurantId: string,
  params: { status?: string; cursor?: string; limit?: number } = {}
) {
  const q = new URLSearchParams();
  if (params.status) q.set("status", params.status);
  if (params.cursor) q.set("cursor", params.cursor);
  if (params.limit != null) q.set("limit", String(params.limit));
  const qs = q.toString();
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders${qs ? `?${qs}` : ""}`
  ).then(parseOrderList);
}

export function getRestaurantOrder(restaurantId: string, orderId: string) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}`
  ).then((raw) => normalizeRestaurantOrder(raw));
}

export function acceptRestaurantOrder(
  restaurantId: string,
  orderId: string,
  prepTimeSec: number
) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/acceptance`,
    {
      method: "POST",
      body: { prep_time_sec: Math.max(0, Math.round(prepTimeSec)) },
      idempotencyKey: newIdempotencyKey(),
    }
  ).then((raw) => normalizeRestaurantOrder(raw));
}

export function rejectRestaurantOrder(
  restaurantId: string,
  orderId: string,
  reason: string
) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/reject`,
    {
      method: "POST",
      body: { reason },
      idempotencyKey: newIdempotencyKey(),
    }
  ).then((raw) => normalizeRestaurantOrder(raw));
}

function versionFromUnknown(raw: unknown): number | undefined {
  const o = asRecord(raw);
  if (!o) return undefined;
  return (
    asNumber(o.version) ??
    asNumber(o.current_version) ??
    asNumber(o.expected_version) ??
    asNumber(o.order_version)
  );
}

export async function updateRestaurantOrderStatus(
  restaurantId: string,
  orderId: string,
  status: RestaurantKitchenStatus,
  version?: number
) {
  const fresh = await getRestaurantOrder(restaurantId, orderId);
  let expected = fresh?.version ?? version;
  if (expected == null && __DEV__) {
    console.warn("[restaurant] missing order version", {
      orderId,
      status: fresh?.status,
    });
  }

  const post = (nextVersion?: number) =>
    authedRequest<unknown>(
      `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/status`,
      {
        method: "POST",
        body:
          nextVersion == null
            ? { status }
            : { status, version: nextVersion },
        idempotencyKey: newIdempotencyKey(),
      }
    ).then((raw) => normalizeRestaurantOrder(raw) ?? fresh);

  try {
    return await post(expected);
  } catch (err) {
    if (!(err instanceof ApiError) || err.problem.code !== "order_version_conflict") {
      throw err;
    }
    const retry = await getRestaurantOrder(restaurantId, orderId);
    expected = retry?.version ?? versionFromUnknown(err.problem.raw);
    if (expected == null) throw err;
    return post(expected);
  }
}

export function listKitchenTickets(restaurantId: string) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/kds/tickets`
  ).then(parseOrderList);
}

export type PickupCode = {
  order_id?: string;
  code: string;
  expires_at?: string;
};

export function getPickupCode(restaurantId: string, orderId: string) {
  return authedRequest<PickupCode>(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/pickup-code`
  );
}

export function proposeItemAdjustment(
  restaurantId: string,
  orderId: string,
  body: {
    line_id: number;
    action: "replace" | "remove";
    replacement_item_id?: string;
  }
) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/item-adjustments`,
    {
      method: "POST",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export type FleetPolicy =
  | "quickserve_first"
  | "restaurant_fleet_first"
  | "fastest";

export function patchDeliveryPolicy(
  restaurantId: string,
  fleetPolicy: FleetPolicy
) {
  return authedRequest<RestaurantProfile>(
    `/restaurants/${encodeURIComponent(restaurantId)}/delivery-policy`,
    {
      method: "PATCH",
      body: { fleet_policy: fleetPolicy },
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function patchCashPolicy(restaurantId: string, acceptsCash: boolean) {
  return authedRequest<RestaurantProfile>(
    `/restaurants/${encodeURIComponent(restaurantId)}/cash-policy`,
    {
      method: "PATCH",
      body: { accepts_cash: acceptsCash },
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export type RestaurantCourier = {
  id: string;
  display_name?: string;
  vehicle?: string;
  kyc_status?: string;
  status?: string;
  linked_status?: string;
};

export function listRestaurantCouriers(restaurantId: string) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/couriers`
  ).then((raw) => {
    if (Array.isArray(raw)) return raw as RestaurantCourier[];
    const page =
      raw && typeof raw === "object"
        ? (raw as { items?: RestaurantCourier[] })
        : null;
    return page?.items ?? [];
  });
}

export function linkRestaurantCourier(restaurantId: string, courierId: string) {
  return authedRequest<void>(
    `/restaurants/${encodeURIComponent(restaurantId)}/couriers/${encodeURIComponent(courierId)}/link`,
    { method: "POST", idempotencyKey: newIdempotencyKey() }
  );
}

export function unlinkRestaurantCourier(
  restaurantId: string,
  courierId: string
) {
  return authedRequest<void>(
    `/restaurants/${encodeURIComponent(restaurantId)}/couriers/${encodeURIComponent(courierId)}/link`,
    { method: "DELETE", idempotencyKey: newIdempotencyKey() }
  );
}

export function rateOrderCourier(
  restaurantId: string,
  orderId: string,
  body: {
    pickupPunctuality: number;
    staffRespect: number;
    procedureCompliance: number;
    orderHandling: number;
    comment?: string;
  }
) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/courier-rating`,
    {
      method: "POST",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export type CourierRestaurantPerformance = {
  successfulDeliveries?: number;
  totalDistanceKm?: number;
  averageDeliveryTimeSec?: number;
  reputation?: { displayName?: string; qualityLevel?: string; score?: number };
};

export function getCourierRestaurantPerformance(
  restaurantId: string,
  courierId: string
) {
  return authedRequest<CourierRestaurantPerformance>(
    `/restaurants/${encodeURIComponent(restaurantId)}/couriers/${encodeURIComponent(courierId)}/performance`
  );
}

export function acknowledgeKitchenTicket(
  restaurantId: string,
  orderId: string
) {
  return authedRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/kds/tickets/${encodeURIComponent(orderId)}/acknowledgement`,
    {
      method: "POST",
      idempotencyKey: newIdempotencyKey(),
    }
  );
}
