/**
 * Local planar geometry for navigation.
 *
 * City-scale routes (a few km) are projected onto a flat metric plane with an
 * equirectangular projection around a reference point. Inside that plane,
 * distances, segment projections and bearings are cheap and accurate to well
 * under 0.5 %, which is far below GPS noise.
 */
import { bearingDeg, type LatLng } from "@/lib/map/geo";

const EARTH_RADIUS_M = 6_371_000;
/** Metres per degree of latitude (same sphere as `distanceMeters` in geo.ts). */
const METERS_PER_DEG = (EARTH_RADIUS_M * Math.PI) / 180;

/** Point in the local plane, metres. x = east, y = north. */
export type XY = { x: number; y: number };

export type Projection = {
  origin: LatLng;
  metersPerDegLat: number;
  metersPerDegLng: number;
};

export function createProjection(origin: LatLng): Projection {
  return {
    origin,
    metersPerDegLat: METERS_PER_DEG,
    metersPerDegLng: METERS_PER_DEG * Math.cos((origin.lat * Math.PI) / 180),
  };
}

export function toXY(projection: Projection, p: LatLng): XY {
  return {
    x: (p.lng - projection.origin.lng) * projection.metersPerDegLng,
    y: (p.lat - projection.origin.lat) * projection.metersPerDegLat,
  };
}

export function toLatLng(projection: Projection, p: XY): LatLng {
  return {
    lat: projection.origin.lat + p.y / projection.metersPerDegLat,
    lng: projection.origin.lng + p.x / projection.metersPerDegLng,
  };
}

export function distanceXY(a: XY, b: XY): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export type SegmentProjection = {
  /** Position of the projection on the segment, 0 (at a) .. 1 (at b). */
  t: number;
  /** Closest point on the segment. */
  x: number;
  y: number;
  /** Distance from the input point to the closest point, metres. */
  distanceMeters: number;
};

/** Projects `p` onto the segment a-b, clamped to the segment. Handles a === b. */
export function projectOnSegment(p: XY, a: XY, b: XY): SegmentProjection {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a.x + dx * t;
  const y = a.y + dy * t;
  return { t, x, y, distanceMeters: Math.hypot(p.x - x, p.y - y) };
}

/** Precomputed, immutable view of a polyline. Build once per route. */
export type RouteIndex = {
  path: readonly LatLng[];
  projection: Projection;
  /** Projected vertices, same length as `path`. */
  xy: readonly XY[];
  /** Distance along the route at each vertex, metres. `cumulative[0] === 0`. */
  cumulative: readonly number[];
  /** Length of segment i (vertex i to i + 1), metres. */
  segmentLengths: readonly number[];
  /** Bearing of segment i in degrees [0, 360). Zero-length segments inherit a neighbour's. */
  segmentBearings: readonly number[];
  /** `path.length - 1` (0 for a single point). */
  segmentCount: number;
  /** Total route length, metres (planar, consistent with `cumulative`). */
  totalMeters: number;
};

export function buildRouteIndex(path: readonly LatLng[]): RouteIndex {
  if (path.length === 0) throw new RangeError("buildRouteIndex: path is empty");

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of path) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  const projection = createProjection({
    lat: (minLat + maxLat) / 2,
    lng: (minLng + maxLng) / 2,
  });
  const xy = path.map((p) => toXY(projection, p));

  const segmentCount = path.length - 1;
  const cumulative: number[] = [0];
  const segmentLengths: number[] = [];
  const bearings: number[] = [];
  for (let i = 0; i < segmentCount; i++) {
    const len = distanceXY(xy[i], xy[i + 1]);
    segmentLengths.push(len);
    cumulative.push(cumulative[i] + len);
    bearings.push(len > 0 ? bearingDeg(path[i], path[i + 1]) : NaN);
  }
  fillMissingBearings(bearings);

  return {
    path,
    projection,
    xy,
    cumulative,
    segmentLengths,
    segmentBearings: bearings,
    segmentCount,
    totalMeters: cumulative[cumulative.length - 1],
  };
}

/** Zero-length segments take the previous bearing, or the next one at the start. */
function fillMissingBearings(bearings: number[]) {
  let last = bearings.find((b) => !Number.isNaN(b));
  if (last === undefined) last = 0;
  for (let i = 0; i < bearings.length; i++) {
    if (Number.isNaN(bearings[i])) bearings[i] = last;
    else last = bearings[i];
  }
}

export type RoutePosition = {
  point: LatLng;
  segmentIndex: number;
  bearingDeg: number;
};

/** Index of the segment containing `alongMeters` (binary search, clamped). */
export function segmentAtAlong(index: RouteIndex, alongMeters: number): number {
  if (index.segmentCount === 0) return 0;
  const { cumulative } = index;
  let lo = 0;
  let hi = index.segmentCount - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cumulative[mid] <= alongMeters) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Position on the route at a given along-distance (clamped to [0, total]). */
export function locateAlong(index: RouteIndex, alongMeters: number): RoutePosition {
  if (index.segmentCount === 0) {
    return { point: index.path[0], segmentIndex: 0, bearingDeg: 0 };
  }
  const along = Math.min(Math.max(alongMeters, 0), index.totalMeters);
  const i = segmentAtAlong(index, along);
  const len = index.segmentLengths[i];
  const t = len > 0 ? (along - index.cumulative[i]) / len : 0;
  const a = index.xy[i];
  const b = index.xy[i + 1];
  return {
    point: toLatLng(index.projection, {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    }),
    segmentIndex: i,
    bearingDeg: index.segmentBearings[i],
  };
}
