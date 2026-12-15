/**
 * Fixtures for the navigation unit tests (not imported by app code).
 * Builds synthetic routes around Yaoundé with an analytic ground truth that does
 * not depend on `geometry.ts`, so tests are not circular.
 */
import type { LatLng } from "@/lib/map/geo";
import type { NavRoute, NavStep } from "@/lib/nav/types";

export const ORIGIN: LatLng = { lat: 3.85, lng: 11.5 };
const M_PER_DEG_LAT = (6_371_000 * Math.PI) / 180;

/** Moves `origin` by dx metres east and dy metres north. */
export function offsetMeters(origin: LatLng, dx: number, dy: number): LatLng {
  return {
    lat: origin.lat + dy / M_PER_DEG_LAT,
    lng: origin.lng + dx / (M_PER_DEG_LAT * Math.cos((origin.lat * Math.PI) / 180)),
  };
}

export type Meters = readonly [x: number, y: number];

/** Corner points (metres east/north of ORIGIN) of the standard test route: 1000 N, 800 E, 500 N. */
export const CORNERS: readonly Meters[] = [
  [0, 0],
  [0, 1000],
  [800, 1000],
  [800, 1500],
];
export const TOTAL_M = 2300;

/** Polyline through `corners`, with a vertex every `spacing` metres. */
export function pathFromCorners(corners: readonly Meters[], spacing = 20, origin = ORIGIN): LatLng[] {
  const out: LatLng[] = [offsetMeters(origin, corners[0][0], corners[0][1])];
  for (let i = 1; i < corners.length; i++) {
    const [x0, y0] = corners[i - 1];
    const [x1, y1] = corners[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / spacing));
    for (let k = 1; k <= n; k++) {
      out.push(offsetMeters(origin, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n));
    }
  }
  return out;
}

/** Ground-truth position `along` metres along `corners` (clamped). */
export function pointAlong(corners: readonly Meters[], along: number, origin = ORIGIN): LatLng {
  let remaining = Math.max(0, along);
  for (let i = 1; i < corners.length; i++) {
    const [x0, y0] = corners[i - 1];
    const [x1, y1] = corners[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (remaining <= len || i === corners.length - 1) {
      const t = len > 0 ? Math.min(1, remaining / len) : 0;
      return offsetMeters(origin, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    }
    remaining -= len;
  }
  return offsetMeters(origin, corners[0][0], corners[0][1]);
}

/** Position on the standard route, optionally displaced by (dx, dy) metres. */
export function onRoute(along: number, dx = 0, dy = 0): LatLng {
  const p = pointAlong(CORNERS, along);
  return dx || dy ? offsetMeters(p, dx, dy) : p;
}

const at = (m: Meters) => offsetMeters(ORIGIN, m[0], m[1]);

export function makeSteps(): NavStep[] {
  return [
    {
      id: 11,
      instruction: "Tournez à droite",
      voiceInstruction: "Tournez à droite sur l'avenue Kennedy",
      distanceMeters: 1000,
      durationSeconds: 100,
      maneuver: "turn-right",
      start: at(CORNERS[0]),
      end: at(CORNERS[1]),
    },
    {
      id: 12,
      instruction: "Tournez à gauche",
      voiceInstruction: "Tournez à gauche sur la rue Narvik",
      distanceMeters: 800,
      durationSeconds: 120,
      maneuver: "turn-left",
      start: at(CORNERS[1]),
      end: at(CORNERS[2]),
    },
    {
      id: 13,
      instruction: "Vous êtes arrivé",
      voiceInstruction: "Vous êtes arrivé à destination",
      distanceMeters: 500,
      durationSeconds: 60,
      maneuver: "arrive",
      start: at(CORNERS[2]),
      end: at(CORNERS[3]),
    },
  ];
}

/** The standard 2300 m / 280 s route with three steps (ids 11, 12, 13). */
export function makeRoute(overrides: Partial<NavRoute> = {}): NavRoute {
  return {
    distanceMeters: TOTAL_M,
    durationSeconds: 280,
    path: pathFromCorners(CORNERS),
    steps: makeSteps(),
    ...overrides,
  };
}

/** Deterministic PRNG in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard-normal sample (Box-Muller). */
export function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}
