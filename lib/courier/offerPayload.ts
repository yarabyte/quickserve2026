import type { IncomingOffer } from "@/lib/courier/types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function pickString(
  data: Record<string, unknown>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function pickNumber(
  data: Record<string, unknown>,
  ...keys: string[]
): number | undefined {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return undefined;
}

function pickStringArray(
  data: Record<string, unknown>,
  ...keys: string[]
): string[] | undefined {
  for (const key of keys) {
    const value = data[key];
    if (Array.isArray(value)) {
      const items = value.filter((v): v is string => typeof v === "string");
      if (items.length) return items;
    }
    if (typeof value === "string" && value.trim()) {
      return value.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }
  return undefined;
}

function eventOf(data: Record<string, unknown>) {
  return (
    pickString(data, "event", "type", "kind", "name", "action") ?? ""
  ).toLowerCase();
}

export function offerFromPushData(
  raw: Record<string, unknown> | null | undefined
): IncomingOffer | null {
  const data = asRecord(raw);
  if (!data) return null;
  const nested = asRecord(data.offer) ?? asRecord(data.data) ?? data;
  const id = pickString(
    nested,
    "offer_id",
    "offerId",
    "id",
    "dispatch_offer_id"
  );
  if (!id) return null;

  return {
    id,
    event: eventOf(data) || eventOf(nested) || undefined,
    missionId: pickString(nested, "mission_id", "missionId"),
    expiresAt: pickString(nested, "expires_at", "expiresAt"),
    fare: pickNumber(
      nested,
      "fare",
      "payout",
      "amount",
      "courier_payout",
      "courier_share"
    ),
    currency: pickString(nested, "currency", "currency_code") ?? "XAF",
    pickupName: pickString(
      nested,
      "pickup_name",
      "restaurant_name",
      "pickupName",
      "restaurantName"
    ),
    pickupAddress: pickString(
      nested,
      "pickup_address",
      "restaurant_address",
      "pickupAddress"
    ),
    pickupDistanceM: pickNumber(
      nested,
      "pickup_distance_m",
      "pickup_distance",
      "pickupDistanceM"
    ),
    dropoffAddress: pickString(
      nested,
      "dropoff_address",
      "delivery_address",
      "dropoffAddress"
    ),
    dropoffDistanceM: pickNumber(
      nested,
      "dropoff_distance_m",
      "dropoff_distance",
      "dropoffDistanceM"
    ),
    etaMinutes: pickNumber(nested, "eta_minutes", "etaMinutes", "eta"),
    totalDistanceM: pickNumber(
      nested,
      "total_distance_m",
      "total_distance",
      "totalDistanceM"
    ),
    orderIds: pickStringArray(nested, "order_ids", "orderIds", "order_id"),
  };
}

export type CourierPushKind =
  | "offer"
  | "offer_gone"
  | "kyc"
  | "safety"
  | "address"
  | "cash"
  | "rest"
  | "unknown";

export function classifyCourierPush(
  raw: Record<string, unknown> | null | undefined
): { kind: CourierPushKind; offer?: IncomingOffer; offerId?: string } {
  const data = asRecord(raw);
  if (!data) return { kind: "unknown" };
  const event = eventOf(data);
  const offer = offerFromPushData(data);
  const offerId = offer?.id;

  if (
    event.includes("expired") ||
    event.includes("cancelled") ||
    event.includes("canceled") ||
    event.includes("attribu") ||
    event.includes("taken")
  ) {
    return { kind: "offer_gone", offerId };
  }
  if (event.includes("kyc")) return { kind: "kyc" };
  if (event.includes("safety") || event.includes("sos") || event.includes("alerte")) {
    return { kind: "safety" };
  }
  if (event.includes("address") || event.includes("adresse")) {
    return { kind: "address" };
  }
  if (event.includes("cash") || event.includes("remise") || event.includes("encours")) {
    return { kind: "cash" };
  }
  if (
    event.includes("rest") ||
    event.includes("repos") ||
    event.includes("pause") ||
    event.includes("recovery")
  ) {
    return { kind: "rest" };
  }
  if (offer && (event.includes("offer") || event.includes("course") || !event)) {
    return { kind: "offer", offer };
  }
  if (offer) return { kind: "offer", offer };
  return { kind: "unknown" };
}
