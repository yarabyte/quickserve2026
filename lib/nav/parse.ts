import type { LatLng } from "@/lib/map/geo";
import type { NavRoute, NavStep } from "@/lib/nav/types";

type Rec = Record<string, unknown>;

const rec = (v: unknown): Rec | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null;
const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v : undefined;

function point(v: unknown): LatLng | null {
  const r = rec(v);
  if (!r) return null;
  const lat = num(r.latitude) ?? num(r.lat);
  const lng = num(r.longitude) ?? num(r.lng);
  return lat != null && lng != null ? { lat, lng } : null;
}

/** GeoJSON coordinates are [lng, lat]. Invalid pairs are dropped, never swapped. */
export function geojsonToPath(coordinates: unknown): LatLng[] {
  if (!Array.isArray(coordinates)) return [];
  const out: LatLng[] = [];
  for (const c of coordinates) {
    if (!Array.isArray(c) || c.length < 2) continue;
    const lng = num(c[0]);
    const lat = num(c[1]);
    if (lat == null || lng == null) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    out.push({ lat, lng });
  }
  return out;
}

function parseStep(raw: unknown, index: number): NavStep | null {
  const s = rec(raw);
  if (!s) return null;
  const start = point(s.start_location);
  const end = point(s.end_location);
  const instruction = str(s.instruction);
  if (!start || !end || !instruction) return null;
  return {
    id: num(s.id) ?? index + 1,
    instruction,
    voiceInstruction: str(s.voice_instruction) ?? instruction,
    distanceMeters: Math.max(0, num(s.distance_meters) ?? 0),
    durationSeconds: Math.max(0, num(s.duration_seconds) ?? 0),
    maneuver: str(s.maneuver) ?? "straight",
    bearingBefore: num(s.bearing_before),
    bearingAfter: num(s.bearing_after),
    start,
    end,
  };
}

export function parseRoute(raw: unknown): NavRoute | null {
  const r = rec(raw);
  if (!r) return null;
  const geometry = rec(r.geometry);
  if (!geometry) return null;
  // Only GeoJSON is supported. A polyline string would need its own decoder.
  if (geometry.encoding && geometry.encoding !== "geojson") return null;
  const path = geojsonToPath(geometry.coordinates);
  if (path.length < 2) return null;
  const steps = (Array.isArray(r.steps) ? r.steps : [])
    .map(parseStep)
    .filter((s): s is NavStep => s !== null);
  return {
    distanceMeters: Math.max(0, num(r.distance_meters) ?? 0),
    durationSeconds: Math.max(0, num(r.duration_seconds) ?? 0),
    path,
    steps,
    provider: str(r.provider),
    generatedAt: str(r.generated_at),
  };
}

/** Ce que le livreur doit encaisser : seulement pour une commande payée en espèces. */
export type NavPayment = {
  method: string;
  amountToCollect?: number;
  currency?: string;
};

/** Où en est la remise du code : jamais le code lui-même. */
export type NavHandover = {
  codeReady: boolean;
  verified: boolean;
  locked: boolean;
  attemptsLeft: number;
};

function parsePayment(raw: unknown): NavPayment | undefined {
  const r = rec(raw);
  const method = str(r?.method);
  if (!r || !method) return undefined;
  const amount = num(r.amount_to_collect);
  return {
    method,
    amountToCollect: amount !== undefined && amount >= 0 ? Math.round(amount) : undefined,
    currency: str(r.currency),
  };
}

function parseHandover(raw: unknown): NavHandover | undefined {
  const r = rec(raw);
  if (!r) return undefined;
  const left = num(r.attempts_left);
  return {
    codeReady: r.code_ready === true,
    verified: r.verified === true,
    locked: r.locked === true,
    attemptsLeft: left === undefined ? 5 : Math.max(0, Math.min(5, Math.round(left))),
  };
}

export type ParsedNavigation = {
  mission_id: string;
  order_id?: string;
  target?: string;
  status?: string;
  lat: number;
  lng: number;
  address?: string;
  /** Consignes saisies par le client (portail, étage, repère). */
  notes?: string;
  payment?: NavPayment;
  handover?: NavHandover;
  origin?: LatLng;
  route?: NavRoute;
};

/**
 * Accepts the new envelope `{success, data:{destination, route}}`, the bare
 * `data` object, and the legacy flat `{lat, lng, address}` payload.
 */
export function parseNavigationResponse(raw: unknown): ParsedNavigation | null {
  const root = rec(raw);
  if (!root) return null;
  const data = rec(root.data) ?? root;
  const destination = point(data.destination) ?? point(data);
  if (!destination) return null;
  const dest = rec(data.destination);
  return {
    mission_id: str(data.mission_id) ?? "",
    order_id: str(data.order_id),
    target: str(data.target),
    status: str(data.status),
    lat: destination.lat,
    lng: destination.lng,
    address: str(dest?.address) ?? str(data.address),
    notes: str(dest?.notes),
    payment: parsePayment(dest?.payment),
    handover: parseHandover(dest?.handover),
    origin: point(data.origin) ?? undefined,
    route: parseRoute(data.route) ?? undefined,
  };
}
