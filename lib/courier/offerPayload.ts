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

  const termsRaw = asRecord(nested.terms);
  const etaSeconds = pickNumber(nested, "eta_seconds", "etaSeconds");
  const estEarnings = pickNumber(
    nested,
    "est_earnings_xaf",
    "estEarningsXaf",
    "fare_xaf"
  );
  const fare =
    pickNumber(
      nested,
      "fare",
      "payout",
      "amount",
      "courier_payout",
      "courier_share",
      "est_earnings_xaf"
    ) ?? estEarnings;

  return {
    id,
    event: eventOf(data) || eventOf(nested) || undefined,
    missionId: pickString(nested, "mission_id", "missionId"),
    expiresAt: pickString(nested, "expires_at", "expiresAt"),
    fare,
    currency: pickString(nested, "currency", "currency_code") ?? "XAF",
    pickupName: pickString(
      nested,
      "pickup_name",
      "restaurant_name",
      "restaurant",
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
      "pickupDistanceM",
      "distance_m"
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
    etaMinutes:
      pickNumber(nested, "eta_minutes", "etaMinutes", "eta") ??
      (etaSeconds != null ? Math.max(1, Math.round(etaSeconds / 60)) : undefined),
    totalDistanceM: pickNumber(
      nested,
      "total_distance_m",
      "total_distance",
      "totalDistanceM",
      "trip_m"
    ),
    orderIds: pickStringArray(nested, "order_ids", "orderIds", "order_id"),
    premiumXaf: pickNumber(nested, "premium_xaf", "premiumXaf"),
    estEarningsXaf: estEarnings,
    pickupLat: pickNumber(nested, "pickup_lat", "pickupLat"),
    pickupLng: pickNumber(nested, "pickup_lng", "pickupLng"),
    dropoffLat: pickNumber(nested, "dropoff_lat", "dropoffLat"),
    dropoffLng: pickNumber(nested, "dropoff_lng", "dropoffLng"),
    wave: pickNumber(nested, "wave"),
    terms: termsRaw ?? undefined,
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
  | "message"
  | "unknown";

export type OfferGoneReason = "cancelled" | "expired" | "taken" | "withdrawn";

export function classifyCourierPush(
  raw: Record<string, unknown> | null | undefined
): {
  kind: CourierPushKind;
  offer?: IncomingOffer;
  offerId?: string;
  /** Why an offer is gone. Only "cancelled" can concern a mission in progress. */
  goneReason?: OfferGoneReason;
  /** A message from the customer: the order it belongs to. */
  orderId?: string;
  messageId?: string;
} {
  const data = asRecord(raw);
  if (!data) return { kind: "unknown" };
  const event = eventOf(data);
  const offer = offerFromPushData(data);
  const offerId = offer?.id;

  // A chat message carries the keys of its order, which can look like an
  // offer's: it is told apart first.
  if (event.includes("message")) {
    return {
      kind: "message",
      orderId: pickString(data, "order_id", "orderId"),
      messageId: pickString(data, "message_id", "messageId"),
    };
  }

  if (
    event.includes("expired") ||
    event.includes("cancelled") ||
    event.includes("canceled") ||
    event.includes("withdrawn") ||
    event.includes("attribu") ||
    event.includes("taken")
  ) {
    const goneReason: OfferGoneReason =
      event.includes("cancelled") || event.includes("canceled")
        ? "cancelled"
        : event.includes("expired")
          ? "expired"
          : event.includes("withdrawn")
            ? "withdrawn"
            : "taken";
    return { kind: "offer_gone", offerId, goneReason };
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
  if (
    offer &&
    (event === "offer" ||
      event.includes("offer") ||
      event.includes("course") ||
      !event)
  ) {
    return { kind: "offer", offer };
  }
  if (offer) return { kind: "offer", offer };
  return { kind: "unknown" };
}
