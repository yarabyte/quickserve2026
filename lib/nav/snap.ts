/**
 * Map matching: projects a GPS fix onto the route polyline.
 *
 * The search is limited to a window of segments around the previous match so
 * that (a) it is cheap, (b) out-and-back or looping routes cannot make the
 * position jump to a lookalike stretch of road, and (c) progress is monotonic.
 */
import type { LatLng } from "@/lib/map/geo";
import {
  distanceXY,
  locateAlong,
  projectOnSegment,
  toLatLng,
  toXY,
  type RouteIndex,
} from "@/lib/nav/geometry";

export type SnapResult = {
  /** Distance travelled along the route at the snapped point, metres. Never decreases when a hint is passed. */
  alongMeters: number;
  /** Perpendicular distance from the fix to the route, metres. */
  crossTrackMeters: number;
  /** Snapped point on the polyline. */
  point: LatLng;
  segmentIndex: number;
  /** Direction of travel of the matched segment, degrees [0, 360). */
  bearingDeg: number;
};

/** The previous result (or anything with the same two fields). */
export type SnapHint = Pick<SnapResult, "alongMeters" | "segmentIndex">;

/** Search windows in segments, tried in order until a match within SNAP_ACCEPT_DISTANCE_M is found. */
export const SNAP_WINDOWS = [
  { back: 2, forward: 40 },
  { back: 10, forward: 200 },
  { back: Infinity, forward: Infinity },
] as const;

/** A window result closer than this is accepted; otherwise the next, wider window is tried. */
export const SNAP_ACCEPT_DISTANCE_M = 100;

type Candidate = {
  segmentIndex: number;
  t: number;
  x: number;
  y: number;
  distance: number;
};

function candidateAt(index: RouteIndex, p: { x: number; y: number }, i: number): Candidate {
  const proj = projectOnSegment(p, index.xy[i], index.xy[i + 1]);
  return { segmentIndex: i, t: proj.t, x: proj.x, y: proj.y, distance: proj.distanceMeters };
}

/**
 * Best segment in [lo, hi] (`start` must lie inside it). Segments are visited
 * from `start` forward first and then backward, so exact ties favour moving
 * forward along the route.
 */
function scanWindow(
  index: RouteIndex,
  p: { x: number; y: number },
  lo: number,
  hi: number,
  start: number
): Candidate {
  let best = candidateAt(index, p, start);
  for (let i = start + 1; i <= hi; i++) {
    const c = candidateAt(index, p, i);
    if (c.distance < best.distance) best = c;
  }
  for (let i = start - 1; i >= lo; i--) {
    const c = candidateAt(index, p, i);
    if (c.distance < best.distance) best = c;
  }
  return best;
}

/**
 * Snaps `fix` to the route.
 *
 * - Without `hint` the whole route is searched (first fix of a trip).
 * - With `hint`, windows `SNAP_WINDOWS` around `hint.segmentIndex` are tried in
 *   turn. If nothing is within `SNAP_ACCEPT_DISTANCE_M` even after widening, the
 *   result of the *narrowest* window is returned: the courier is simply off
 *   route, and we must not teleport the progress to a far-away stretch.
 * - `alongMeters` is clamped to `hint.alongMeters`, so progress is monotonic
 *   (GPS jitter or reversing never moves the snapped position backwards).
 *   `crossTrackMeters` is still the true perpendicular distance.
 */
export function snapToRoute(
  index: RouteIndex,
  fix: LatLng,
  hint?: SnapHint | null
): SnapResult {
  if (index.segmentCount === 0) {
    const only = index.path[0];
    const d = distanceXY(toXY(index.projection, fix), index.xy[0]);
    return { alongMeters: 0, crossTrackMeters: d, point: only, segmentIndex: 0, bearingDeg: 0 };
  }

  const p = toXY(index.projection, fix);
  const last = index.segmentCount - 1;
  let best: Candidate;

  if (!hint) {
    best = scanWindow(index, p, 0, last, 0);
  } else {
    const h = Math.min(Math.max(Math.trunc(hint.segmentIndex) || 0, 0), last);
    let narrowest: Candidate | undefined;
    let accepted: Candidate | undefined;
    for (const w of SNAP_WINDOWS) {
      const lo = Math.max(0, h - w.back);
      const hi = Math.min(last, h + w.forward);
      const cand = scanWindow(index, p, lo, hi, h);
      narrowest ??= cand;
      if (cand.distance <= SNAP_ACCEPT_DISTANCE_M) {
        accepted = cand;
        break;
      }
    }
    best = accepted ?? narrowest!;
  }

  const along = index.cumulative[best.segmentIndex] + best.t * index.segmentLengths[best.segmentIndex];

  if (hint && along < hint.alongMeters) {
    // Behind the previous progress: hold position on the route.
    const held = locateAlong(index, hint.alongMeters);
    return {
      alongMeters: Math.min(hint.alongMeters, index.totalMeters),
      crossTrackMeters: best.distance,
      point: held.point,
      segmentIndex: held.segmentIndex,
      bearingDeg: held.bearingDeg,
    };
  }

  return {
    alongMeters: along,
    crossTrackMeters: best.distance,
    point: toLatLng(index.projection, { x: best.x, y: best.y }),
    segmentIndex: best.segmentIndex,
    bearingDeg: index.segmentBearings[best.segmentIndex],
  };
}
