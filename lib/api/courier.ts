import { ApiError, authedRequest, authedUpload } from "@/lib/api/client";
import {
  parseNavigationResponse,
  type NavHandover,
  type NavPayment,
} from "@/lib/nav/parse";
import type { NavRoute } from "@/lib/nav/types";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type MediaUpload = {
  asset_id: string;
  ref: string;
  purpose: string;
  content_type: string;
  size_bytes: number;
  url: string;
  expires_at: string;
  av_status: string;
};

export type CourierKycStatus =
  | "pending"
  | "submitted"
  | "validated"
  | "rejected";

export type CourierOpsStatus =
  | "offline"
  | "idle"
  | "to_pickup"
  | "delivering"
  | "paused"
  | "suspended";

export type CourierVehicle =
  | "motorcycle"
  | "scooter"
  | "bicycle"
  | "car"
  | "foot";

export type CourierProfile = {
  id: string;
  display_name: string;
  vehicle: string;
  kyc_status: string;
  status: string;
  cash_balance: number;
  acceptance_rate_bps: number;
  capacity_orders: number;
};

export type CourierShift = {
  id: number;
  courier_id: string;
  zone_id: string;
  started_at: string;
  ended_at?: string;
};

export type CourierCashLevel = "ok" | "warning" | "blocked";

export type CourierCash = {
  courier_id: string;
  cash_balance: number;
  ceiling: number;
  remaining: number;
  level: string;
};

export type CourierEarnings = {
  courier_id: string;
  currency: string;
  delivered_total: number;
  pending_total: number;
  cash_balance: number;
  upcoming_remittances: number;
};

export type MissionStatus =
  | "pending"
  | "assigned"
  | "to_pickup"
  | "at_restaurant"
  | "delivering"
  | "near_client"
  | "at_client"
  | "completed"
  | "failed"
  | "cancelled";

export type Mission = {
  id: string;
  courier_id?: string;
  zone_id?: string;
  status: MissionStatus | string;
  assigned_at?: string;
  order_ids?: string[];
  created_at?: string;
};

export type OfferRespondResult = {
  mission?: Mission;
  offer?: { id: string; status?: string };
  id?: string;
  status?: string;
  courier_id?: string;
  zone_id?: string;
  assigned_at?: string;
  order_ids?: string[];
  created_at?: string;
};

export type NavigationPoint = {
  mission_id: string;
  order_id?: string;
  target?: "restaurant" | "client" | string;
  lat: number;
  lng: number;
  address?: string;
  /** Consignes du client (portail, étage, repère), seulement vers le client. */
  notes?: string;
  /** Montant à encaisser, seulement pour une commande payée en espèces. */
  payment?: NavPayment;
  /** État du code de remise : prêt, validé, bloqué, essais restants. */
  handover?: NavHandover;
  /** Present when the backend returns a real route (geometry + steps). */
  route?: NavRoute;
  origin?: { lat: number; lng: number };
};

export type RouteStopKind = "pickup" | "dropoff";
export type RouteStopStatus = "pending" | "active" | "completed" | "skipped";

export type RouteStop = {
  id: string | number;
  mission_id?: string;
  order_id?: string;
  restaurant_id?: string;
  kind: RouteStopKind | string;
  sequence: number;
  status: RouteStopStatus | string;
  lat?: number;
  lng?: number;
  address?: string;
  eta_at?: string;
  completed_at?: string;
};

export type RoutePlan = {
  mission_id: string;
  route_version: number;
  next_stop?: RouteStop | null;
  stops: RouteStop[];
};

export type DeliveryProofKind = "code" | "photo";

export type DeliveryProof = {
  id?: string;
  order_id?: string;
  mission_id?: string;
  kind: DeliveryProofKind | string;
};

export type CashRemittance = {
  id: string;
  amount: number;
  currency: string;
  status: string;
};

export type SafetyAlertKind =
  | "incident"
  | "sos"
  | "accident"
  | "threat"
  | "medical"
  | "other";

export type SafetyAlert = {
  id: string;
  courier_id?: string;
  mission_id?: string;
  status: string;
  kind: string;
  note?: string;
  lat?: number;
  lng?: number;
};

export type CourierReputation = {
  courierId?: string;
  courier_id?: string;
  displayName?: string;
  display_name?: string;
  score: number;
  clientRatings?: { average: number; count: number };
  restaurantRatings?: { average: number; count: number };
  opinionScore?: number;
  bayesianOpinionScore?: number;
  totalReviews?: number;
  evaluatedDeliveries?: number;
  qualityLevel?: string;
  performance?: {
    score?: number;
    deliverySuccessRate?: number;
    onTimeRate?: number;
    cancellationFreeRate?: number;
    incidentFreeRate?: number;
    completedMissions?: number;
    terminalMissions?: number;
  };
};

export type PingCoord = {
  latitude: number;
  longitude: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  altitude?: number;
};

export type PingLocation = {
  uuid: string;
  timestamp: string;
  is_moving?: boolean;
  odometer?: number;
  event?: string;
  coords: PingCoord;
  activity?: { type: string; confidence?: number };
  battery?: { level: number; is_charging?: boolean };
  extras?: { delivery_id?: string };
};

export type PingBatchResponse = {
  records: { uuid: string; status: string; reason?: string }[];
  server_time: number;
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
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter((v): v is string => typeof v === "string");
  return items.length ? items : undefined;
}

/** Accept snake_case or the PascalCase SafetyAlert leak (§14.2 / §17.2). */
export function normalizeSafetyAlert(raw: unknown): SafetyAlert {
  const o = asRecord(raw) ?? {};
  return {
    id: asString(o.id) ?? asString(o.ID) ?? "",
    courier_id: asString(o.courier_id) ?? asString(o.CourierID),
    mission_id: asString(o.mission_id) ?? asString(o.MissionID),
    status: asString(o.status) ?? asString(o.Status) ?? "triggered",
    kind: asString(o.kind) ?? asString(o.Kind) ?? "sos",
    note: asString(o.note) ?? asString(o.Note),
    lat: asNumber(o.lat) ?? asNumber(o.Lat),
    lng: asNumber(o.lng) ?? asNumber(o.Lng),
  };
}

export function missionFromUnknown(
  raw: unknown,
  fallback: Partial<Mission> = {}
): Mission | null {
  const root = asRecord(raw);
  if (!root) return null;
  const nested = asRecord(root.mission);
  const src = nested ?? root;
  const id = asString(src.id) ?? fallback.id;
  if (!id) return null;
  return {
    id,
    courier_id: asString(src.courier_id) ?? fallback.courier_id,
    zone_id: asString(src.zone_id) ?? fallback.zone_id,
    status:
      asString(src.status) ??
      fallback.status ??
      "assigned",
    assigned_at: asString(src.assigned_at) ?? fallback.assigned_at,
    order_ids: asStringArray(src.order_ids) ?? fallback.order_ids,
    created_at: asString(src.created_at) ?? fallback.created_at,
  };
}

export function pickupStatuses(status: string | undefined) {
  return (
    status === "assigned" ||
    status === "to_pickup" ||
    status === "at_restaurant"
  );
}

export function dropoffStatuses(status: string | undefined) {
  return (
    status === "delivering" ||
    status === "near_client" ||
    status === "at_client"
  );
}

export function terminalMission(status: string | undefined) {
  return (
    status === "completed" || status === "failed" || status === "cancelled"
  );
}

export function uploadCourierKycDocument(input: {
  fileUri: string;
  mimeType: string;
  fileName?: string;
}) {
  return authedUpload<MediaUpload>("/courier/kyc/documents", {
    fileUri: input.fileUri,
    mimeType: input.mimeType,
    fileName: input.fileName,
    idempotencyKey: newIdempotencyKey(),
  });
}

export function submitCourierKyc(documentRefs: string[]) {
  return authedRequest<CourierProfile>("/courier/kyc/submit", {
    method: "POST",
    body: { document_refs: documentRefs },
    idempotencyKey: newIdempotencyKey(),
  });
}

export function openCourierShift(zoneId: string) {
  return authedRequest<CourierShift>("/courier/shift", {
    method: "POST",
    body: { action: "open", zone_id: zoneId },
    idempotencyKey: newIdempotencyKey(),
  });
}

export function closeCourierShift() {
  return authedRequest<CourierShift>("/courier/shift", {
    method: "POST",
    body: { action: "close" },
    idempotencyKey: newIdempotencyKey(),
  });
}

/**
 * GET /courier/shift: what the server thinks of the courier's shift.
 *  - a shift   → the server agrees the courier is online;
 *  - `null`    → the server has no open shift (closed by the courier, or by
 *                the server after the phone stopped sending positions);
 *  - `undefined` → the answer is unknown: route missing on an older backend
 *                (404/405) or a body that does not look like the contract.
 * Network and auth errors are thrown: the caller keeps its local state.
 */
export async function getCourierShift(): Promise<CourierShift | null | undefined> {
  let body: unknown;
  try {
    body = await authedRequest<unknown>("/courier/shift");
  } catch (err) {
    if (
      err instanceof ApiError &&
      (err.problem.status === 404 || err.problem.status === 405)
    ) {
      return undefined;
    }
    throw err;
  }
  const root =
    body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const data =
    root && root.data && typeof root.data === "object"
      ? (root.data as Record<string, unknown>)
      : root;
  if (!data || !("shift" in data)) return undefined;
  const shift = data.shift;
  if (shift === null) return null;
  if (!shift || typeof shift !== "object") return undefined;
  const s = shift as Record<string, unknown>;
  if (typeof s.started_at !== "string") return undefined;
  return {
    id: typeof s.id === "number" ? s.id : 0,
    courier_id: typeof s.courier_id === "string" ? s.courier_id : "",
    zone_id: typeof s.zone_id === "string" ? s.zone_id : "",
    started_at: s.started_at,
    ...(typeof s.ended_at === "string" ? { ended_at: s.ended_at } : {}),
  };
}

export function getCourierCash() {
  return authedRequest<CourierCash>("/courier/cash");
}

export function getCourierEarnings(currency = "XAF") {
  return authedRequest<CourierEarnings>(
    `/courier/earnings?currency=${encodeURIComponent(currency)}`
  );
}

export type CourierRestMessage = {
  title: string;
  body: string;
};

export type CourierRestState = {
  state: string;
  kind?: "mandatory" | "voluntary";
  rest_until?: string;
  reason?: string;
  vehicle?: string;
  profile_enabled: boolean;
  consecutive_rides: number;
  effort_min: number;
  rides_before_rest?: number;
  effort_left_min?: number;
  heat?: string;
  can_lift: boolean;
  lift_wait_sec?: number;
  pause_after_ride: boolean;
  lifts_today: number;
  message?: CourierRestMessage;
};

function asRestMessage(value: unknown): CourierRestMessage | undefined {
  const o = asRecord(value);
  if (!o) return undefined;
  const title = asString(o.title);
  const body = asString(o.body);
  if (!title && !body) return undefined;
  return { title: title ?? "", body: body ?? "" };
}

export function normalizeCourierRest(raw: unknown): CourierRestState {
  const o = asRecord(raw) ?? {};
  const kind = asString(o.kind);
  return {
    state: asString(o.state) ?? "active",
    kind: kind === "mandatory" || kind === "voluntary" ? kind : undefined,
    rest_until: asString(o.rest_until),
    reason: asString(o.reason),
    vehicle: asString(o.vehicle),
    profile_enabled: o.profile_enabled === true,
    consecutive_rides: asNumber(o.consecutive_rides) ?? 0,
    effort_min: asNumber(o.effort_min) ?? 0,
    rides_before_rest: asNumber(o.rides_before_rest),
    effort_left_min: asNumber(o.effort_left_min),
    heat: asString(o.heat),
    can_lift: o.can_lift === true,
    lift_wait_sec: asNumber(o.lift_wait_sec),
    pause_after_ride: o.pause_after_ride === true,
    lifts_today: asNumber(o.lifts_today) ?? 0,
    message: asRestMessage(o.message),
  };
}

export async function getCourierRest() {
  const raw = await authedRequest<unknown>("/courier/rest");
  return normalizeCourierRest(raw);
}

export function pauseCourierRest(minutes: number) {
  return authedRequest<unknown>("/courier/pause", {
    method: "POST",
    body: { minutes },
    idempotencyKey: newIdempotencyKey(),
  }).then(normalizeCourierRest);
}

export function resumeCourierRest() {
  return authedRequest<unknown>("/courier/resume", {
    method: "POST",
    idempotencyKey: newIdempotencyKey(),
  }).then(normalizeCourierRest);
}

export function liftCourierRest() {
  return authedRequest<unknown>("/courier/rest/lift", {
    method: "POST",
    body: { feeling: "ok" },
    idempotencyKey: newIdempotencyKey(),
  }).then(normalizeCourierRest);
}

export function declareCashRemittance(
  amount: number,
  currency = "XAF",
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<CashRemittance>("/cash/remittances", {
    method: "POST",
    body: { amount, currency },
    idempotencyKey,
  });
}

export function respondToOffer(
  offerId: string,
  accept: boolean,
  reason?: string,
  idempotencyKey: string = newIdempotencyKey()
) {
  const body: { action: "accept" | "refuse"; reason?: string } = {
    action: accept ? "accept" : "refuse",
  };
  if (!accept && reason) body.reason = reason;
  return authedRequest<OfferRespondResult>(
    `/offers/${encodeURIComponent(offerId)}/respond`,
    {
      method: "POST",
      body,
      idempotencyKey,
    }
  );
}

export type CourierOfferListItem = {
  id: string;
  mission_id?: string;
  wave?: number;
  eta_seconds?: number;
  distance_m?: number;
  expires_at?: string;
  restaurant_id?: string;
  restaurant?: string;
  pickup_lat?: number;
  pickup_lng?: number;
  dropoff_lat?: number;
  dropoff_lng?: number;
  premium_xaf?: number;
  est_earnings_xaf?: number;
  terms?: Record<string, unknown>;
};

export type CourierOffersPage = {
  items: CourierOfferListItem[];
  server_time?: number;
};

export function listCourierOffers(signal?: AbortSignal) {
  return authedRequest<CourierOffersPage>("/courier/offers", { signal });
}

export function updateMissionStatus(
  missionId: string,
  body: {
    status: MissionStatus;
    order_id?: string;
    reason?: string;
    lat?: number;
    lng?: number;
    /** Espèces remises par le client, à la clôture d'une commande payée en espèces. */
    cash_received?: number;
  },
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<Mission>(
    `/missions/${encodeURIComponent(missionId)}/status`,
    {
      method: "POST",
      body,
      idempotencyKey,
    }
  );
}

export function completeRouteStop(missionId: string, stopId: string | number) {
  return authedRequest<RoutePlan>(
    `/missions/${encodeURIComponent(missionId)}/route-stops/${encodeURIComponent(String(stopId))}/complete`,
    {
      method: "POST",
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

/**
 * GET /courier/missions/active: the courier's current mission according to
 * the server, used when the phone lost its local copy (reinstall).
 * Returns null when the server says there is none, and undefined when the
 * backend does not know the route yet (404/405 from an older deployment).
 */
export async function getActiveCourierMission(
  signal?: AbortSignal
): Promise<Mission | null | undefined> {
  let raw: unknown;
  try {
    raw = await authedRequest<unknown>("/courier/missions/active", { signal });
  } catch (err) {
    if (err instanceof ApiError && (err.problem.status === 404 || err.problem.status === 405)) {
      return undefined;
    }
    throw err;
  }
  const root = asRecord(raw);
  // Plain `{ mission }`, or the `{ success, data: { mission } }` envelope.
  const body = asRecord(root?.data) ?? root;
  if (!body || body.mission == null) return null;
  const mission = missionFromUnknown(body.mission);
  return mission && !terminalMission(mission.status) ? mission : null;
}

export function getMissionNavigation(
  missionId: string,
  to?: "restaurant" | "client"
) {
  const qs = to ? `?to=${to}` : "";
  return authedRequest<unknown>(
    `/missions/${encodeURIComponent(missionId)}/navigation${qs}`
  ).then((raw) => {
    const parsed = parseNavigationResponse(raw);
    if (!parsed) {
      throw new ApiError({
        status: 422,
        code: "navigation_invalid",
        userMessage: "Itinéraire indisponible pour le moment.",
        raw: {},
      });
    }
    return { ...parsed, mission_id: parsed.mission_id || missionId } as NavigationPoint;
  });
}

export function getMissionRoutePlan(missionId: string) {
  return authedRequest<RoutePlan>(
    `/missions/${encodeURIComponent(missionId)}/route-plan`,
    { headers: { "Cache-Control": "no-store" } }
  );
}

export function submitPickupProof(
  orderId: string,
  body: { mission_id: string; code: string },
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<{ order_id?: string; verified?: boolean }>(
    `/orders/${encodeURIComponent(orderId)}/pickup-proof`,
    {
      method: "POST",
      body,
      idempotencyKey,
    }
  );
}

export function submitDeliveryProof(
  orderId: string,
  body: {
    mission_id: string;
    kind: DeliveryProofKind;
    code?: string;
    photo_path?: string;
    lat?: number;
    lng?: number;
    captured_at?: string;
    device_fingerprint?: string;
    device_signature?: string;
  },
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<DeliveryProof>(
    `/orders/${encodeURIComponent(orderId)}/delivery-proof`,
    {
      method: "POST",
      body,
      idempotencyKey,
    }
  );
}

export function uploadDeliveryProofPhoto(
  orderId: string,
  input: { fileUri: string; mimeType: string; fileName?: string },
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedUpload<MediaUpload>(
    `/orders/${encodeURIComponent(orderId)}/delivery-proof/photo`,
    {
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      fileName: input.fileName,
      idempotencyKey,
    }
  );
}

export function reportClientAbsent(
  orderId: string,
  action: "start" | "fail",
  note?: string,
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<unknown>(
    `/orders/${encodeURIComponent(orderId)}/exceptions/client_absent`,
    {
      method: "POST",
      body: note ? { action, note } : { action },
      idempotencyKey,
    }
  );
}

export function createSafetyAlert(body: {
  mission_id?: string;
  kind?: SafetyAlertKind;
  note?: string;
  lat?: number;
  lng?: number;
}) {
  return authedRequest<unknown>("/courier/safety-alerts", {
    method: "POST",
    body: {
      mission_id: body.mission_id,
      kind: body.kind ?? "incident",
      note: body.note,
      lat: body.lat,
      lng: body.lng,
    },
    idempotencyKey: newIdempotencyKey(),
  }).then(normalizeSafetyAlert);
}

export function getCourierReputation(courierId: string) {
  return authedRequest<CourierReputation>(
    `/couriers/${encodeURIComponent(courierId)}/reputation`
  );
}

export function sendCourierPings(locations: PingLocation[]) {
  return authedRequest<PingBatchResponse>("/pings", {
    method: "POST",
    body: { location: locations },
    apiVersion: 2,
  });
}
