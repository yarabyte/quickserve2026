import { authedRequest } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import { offerFromPushData } from "@/lib/courier/offerPayload";
import type { IncomingOffer } from "@/lib/courier/types";
import { listOrders } from "@/lib/api/orders";
import { fetchTestInbox } from "@/lib/api/testInbox";
import {
  normalizeRestaurantOrder,
  type RestaurantOrder,
} from "@/lib/api/restaurantPartner";
import { isAwaitingCourier, orderStatusRank } from "@/lib/orderStatus";
import { TEST_DISPATCH_COORDS } from "@/lib/api/zones";

export type DispatchOffer = {
  id: string;
  mission_id?: string;
  courier_id?: string;
  wave?: number;
  status?: string;
  expires_at?: string;
  eta_seconds?: number;
  distance_m?: number;
};

export type OfferWaveResult = {
  mission_id?: string;
  wave?: number;
  offers: DispatchOffer[];
  evaluated?: number;
  rejected: Record<string, number>;
  next_wave?: number;
};

export type NearbyDispatch = {
  orderIds: string[];
  offers: IncomingOffer[];
};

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

function collectOrderIds(raw: unknown, into: Set<string>) {
  if (Array.isArray(raw)) {
    for (const item of raw) collectOrderIds(item, into);
    return;
  }
  const o = asRecord(raw);
  if (!o) return;
  const id =
    asString(o.order_id) ??
    asString(o.orderId) ??
    (asString(o.id)?.startsWith("ORD-") ? asString(o.id) : undefined);
  if (id) into.add(id);
  for (const key of ["items", "orders", "offers", "tickets", "nearby"]) {
    if (o[key] != null) collectOrderIds(o[key], into);
  }
}

function collectOffers(raw: unknown, into: IncomingOffer[]) {
  if (Array.isArray(raw)) {
    for (const item of raw) collectOffers(item, into);
    return;
  }
  const o = asRecord(raw);
  if (!o) return;
  const offer = offerFromPushData(o);
  if (offer) into.push(offer);
  for (const key of ["items", "offers", "data"]) {
    if (o[key] != null) collectOffers(o[key], into);
  }
}

function parseWave(raw: unknown): OfferWaveResult {
  const o = asRecord(raw) ?? {};
  const offersRaw = Array.isArray(o.offers) ? o.offers : [];
  const rejected = asRecord(o.rejected) ?? {};
  const rejectedCounts: Record<string, number> = {};
  for (const [key, value] of Object.entries(rejected)) {
    const n = asNumber(value);
    if (n != null) rejectedCounts[key] = n;
  }
  return {
    mission_id: asString(o.mission_id),
    wave: asNumber(o.wave),
    evaluated: asNumber(o.evaluated),
    next_wave: asNumber(o.next_wave),
    rejected: rejectedCounts,
    offers: offersRaw.flatMap((item) => {
      const row = asRecord(item);
      const id = asString(row?.id);
      if (!id) return [];
      const offer: DispatchOffer = { id };
      const missionId = asString(row?.mission_id);
      const courierId = asString(row?.courier_id);
      const wave = asNumber(row?.wave);
      const status = asString(row?.status);
      const expiresAt = asString(row?.expires_at);
      const etaSeconds = asNumber(row?.eta_seconds);
      const distanceM = asNumber(row?.distance_m);
      if (missionId) offer.mission_id = missionId;
      if (courierId) offer.courier_id = courierId;
      if (wave != null) offer.wave = wave;
      if (status) offer.status = status;
      if (expiresAt) offer.expires_at = expiresAt;
      if (etaSeconds != null) offer.eta_seconds = etaSeconds;
      if (distanceM != null) offer.distance_m = distanceM;
      return [offer];
    }),
  };
}

export function summarizeDispatch(result: OfferWaveResult) {
  if (result.offers.length) {
    return `Prête. Offre envoyée à ${result.offers.length} livreur${
      result.offers.length > 1 ? "s" : ""
    }.`;
  }
  const kyc = result.rejected.kyc_non_valide ?? result.rejected.kyc_required;
  if (kyc) {
    return `Prête, mais aucun livreur éligible (KYC non validé · ${kyc}).`;
  }
  const reasons = Object.entries(result.rejected)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${key}: ${count}`)
    .join(", ");
  if (reasons) {
    return `Prête. Aucun livreur retenu (${reasons}).`;
  }
  if (result.evaluated === 0) {
    return "Prête. Aucun livreur en ligne dans la zone.";
  }
  return "Prête. En attente d’un livreur — aucune offre émise.";
}

export function getDispatchNearby(lat: number, lng: number, radius = 8000) {
  const q = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius: String(radius),
    limit: "20",
  });
  return authedRequest<unknown>(`/dispatch/nearby?${q}`).then((raw) => {
    const orderIds = new Set<string>();
    const offers: IncomingOffer[] = [];
    collectOrderIds(raw, orderIds);
    collectOffers(raw, offers);
    return { orderIds: [...orderIds], offers } satisfies NearbyDispatch;
  });
}

export function runDispatchOfferWave(
  orderId: string,
  wave = 1,
  missionId?: string,
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<unknown>("/dispatch/offer", {
    method: "POST",
    body: {
      order_id: orderId,
      wave,
      mission_id: missionId,
    },
    idempotencyKey,
  }).then(parseWave);
}

/**
 * `keyForStep(step)` (step = 1-based index of the wave call in this run, not
 * the wave number: wave 3 can be called twice) lets the caller keep stable
 * idempotency keys so a retry of "Terminé" does not start new waves.
 */
export async function dispatchUntilOffered(
  orderId: string,
  keyForStep?: (step: number) => string
) {
  let step = 0;
  const run = (wave: number, missionId?: string) => {
    step += 1;
    return runDispatchOfferWave(orderId, wave, missionId, keyForStep?.(step));
  };
  let missionId: string | undefined;
  let last = await run(1);
  missionId = last.mission_id;
  if (last.offers.length) return last;
  const second = last.next_wave ?? 2;
  if (second >= 2 && second <= 3) {
    last = await run(second, missionId);
    missionId = last.mission_id ?? missionId;
    if (last.offers.length) return last;
  }
  if ((last.next_wave ?? 0) === 3 || second < 3) {
    last = await run(3, missionId);
  }
  return last;
}

export function incomingFromDispatchOffer(
  offer: DispatchOffer,
  orderId?: string
): IncomingOffer {
  return {
    id: offer.id,
    missionId: offer.mission_id,
    expiresAt: offer.expires_at,
    pickupDistanceM: offer.distance_m,
    etaMinutes:
      offer.eta_seconds != null ? Math.max(1, Math.round(offer.eta_seconds / 60)) : undefined,
    orderIds: orderId ? [orderId] : undefined,
  };
}

export function assignDispatchOrder(
  orderId: string,
  pickup = TEST_DISPATCH_COORDS,
  dropoff = TEST_DISPATCH_COORDS
) {
  return authedRequest<unknown>("/dispatch/assign", {
    method: "POST",
    body: {
      delivery_id: orderId,
      pickup,
      dropoff,
      radius_m: 50_000,
    },
    idempotencyKey: newIdempotencyKey(),
  });
}

export async function listTestPoolOrders(opts?: { excludeIds?: string[] }) {
  const exclude = new Set(opts?.excludeIds ?? []);
  const chunks = await Promise.all([
    fetchTestInbox(),
    listOrders({ limit: 40 })
      .then((page) =>
        (page.items ?? [])
          .map((item) => normalizeRestaurantOrder(item))
          .filter((item): item is RestaurantOrder => !!item)
      )
      .catch(() => [] as RestaurantOrder[]),
  ]);

  const byId = new Map<string, RestaurantOrder>();
  for (const list of chunks) {
    for (const order of list) {
      if (!order?.id) continue;
      const prev = byId.get(order.id);
      if (!prev) {
        byId.set(order.id, order);
        continue;
      }
      const keepStatus =
        orderStatusRank(order.status) >= orderStatusRank(prev.status)
          ? order.status
          : prev.status;
      byId.set(order.id, {
        ...prev,
        ...order,
        status: keepStatus,
        items: order.items.length ? order.items : prev.items,
      });
    }
  }

  return [...byId.values()]
    .filter(
      (order) => isAwaitingCourier(order.status) && !exclude.has(order.id)
    )
    .sort((a, b) => {
      const ta = a.created_at ? Date.parse(a.created_at) : 0;
      const tb = b.created_at ? Date.parse(b.created_at) : 0;
      return tb - ta;
    });
}
