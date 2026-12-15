/**
 * Step progress.
 *
 * The backend gives each step only `start`/`end` coordinates and a length, with
 * no index into the polyline. We therefore snap every step's `end` onto the
 * route once (monotonic, so ends are non-decreasing) and compare the courier's
 * along-distance against those precomputed along-distances.
 */
import { distanceMeters, type LatLng } from "@/lib/map/geo";
import { locateAlong, type RouteIndex } from "@/lib/nav/geometry";
import { snapToRoute, type SnapHint } from "@/lib/nav/snap";
import type { NavRoute } from "@/lib/nav/types";

/** A step counts as done this many metres before its end (the turn is imminent). */
export const STEP_ADVANCE_LEAD_M = 10;
/** Fallback rule: the courier must first get within this radius of the step end... */
export const STEP_FALLBACK_RADIUS_M = 30;
/** ...and then be this much farther from it than the closest approach. */
export const STEP_FALLBACK_PAST_M = 5;
/** A step end farther than this from the polyline is considered unreliable. */
export const STEP_END_MAX_OFFSET_M = 60;

const cache = new WeakMap<NavRoute, { index: RouteIndex; ends: number[] }>();

/**
 * Along-distance (metres) of each step's end on the route. Non-decreasing and
 * clamped to the route length. Cached per route object.
 * If a step end is not near the polyline it falls back to previous end + the
 * step's own `distanceMeters`.
 */
export function getStepEnds(route: NavRoute, index: RouteIndex): number[] {
  const hit = cache.get(route);
  if (hit && hit.index === index) return hit.ends;

  const ends: number[] = [];
  let prevEnd = 0;
  let hint: SnapHint | null = null;
  for (const step of route.steps) {
    const snap = snapToRoute(index, step.end, hint);
    let end =
      snap.crossTrackMeters > STEP_END_MAX_OFFSET_M
        ? prevEnd + step.distanceMeters
        : snap.alongMeters;
    end = Math.min(Math.max(end, prevEnd), index.totalMeters);
    ends.push(end);
    prevEnd = end;
    hint = { alongMeters: end, segmentIndex: locateAlong(index, end).segmentIndex };
  }
  cache.set(route, { index, ends });
  return ends;
}

/** Along-distance at which step `i` starts (the previous step's end, or 0). */
export function getStepStart(ends: readonly number[], i: number): number {
  return i <= 0 ? 0 : ends[Math.min(i, ends.length) - 1] ?? 0;
}

/**
 * Current step index from progress alone: the first step whose end is still more
 * than `STEP_ADVANCE_LEAD_M` ahead. Never returns less than `previousStepIndex`.
 * After the last step it stays on the last step. Returns 0 for a route with no steps.
 */
export function deriveStepProgress(
  route: NavRoute,
  index: RouteIndex,
  alongMeters: number,
  previousStepIndex = 0
): number {
  const count = route.steps.length;
  if (count === 0) return 0;
  const ends = getStepEnds(route, index);
  const last = count - 1;
  let i = Math.min(Math.max(previousStepIndex, 0), last);
  while (i < last && alongMeters >= ends[i] - STEP_ADVANCE_LEAD_M) i++;
  return i;
}

/** Metres from the courier to the end of step `stepIndex` along the route (>= 0). */
export function distanceToStepEnd(
  route: NavRoute,
  index: RouteIndex,
  stepIndex: number,
  alongMeters: number
): number {
  const ends = getStepEnds(route, index);
  const end = ends.length === 0 ? index.totalMeters : ends[Math.min(Math.max(stepIndex, 0), ends.length - 1)];
  return Math.max(0, end - alongMeters);
}

export type StepProgressState = Readonly<{
  stepIndex: number;
  /** True once the courier has been farther than the fallback radius from the step end during this step. */
  seenOutside: boolean;
  /** Closest approach to the step end (metres) after entering the fallback radius; Infinity before. */
  minDistance: number;
}>;

export function createStepProgress(): StepProgressState {
  return { stepIndex: 0, seenOutside: false, minDistance: Infinity };
}

/**
 * One tick of step tracking: `deriveStepProgress` plus the spatial fallback.
 *
 * Fallback: after being outside the 30 m radius of the current step end and then
 * getting inside it, once the position is 5 m farther away than its closest
 * approach the step is considered passed. This rescues a step whose end snapped
 * badly onto the polyline. Pass the *snapped* position (monotone along the route)
 * so GPS jitter cannot fake a "past it" movement. A step that already starts
 * inside the radius never arms the fallback (hairpins); the along rule handles it.
 *
 * `stepIndex` never decreases and never exceeds the last step.
 */
export function updateStepProgress(
  route: NavRoute,
  index: RouteIndex,
  state: StepProgressState,
  alongMeters: number,
  position?: LatLng | null
): StepProgressState {
  const count = route.steps.length;
  if (count === 0) return state;
  const last = count - 1;

  let stepIndex = deriveStepProgress(route, index, alongMeters, state.stepIndex);
  let seenOutside = state.seenOutside;
  let minDistance = state.minDistance;
  if (stepIndex !== state.stepIndex) {
    seenOutside = false;
    minDistance = Infinity;
  }

  if (position && stepIndex < last) {
    const d = distanceMeters(position, route.steps[stepIndex].end);
    if (d > STEP_FALLBACK_RADIUS_M) seenOutside = true;
    else if (seenOutside) minDistance = Math.min(minDistance, d);

    if (Number.isFinite(minDistance) && d >= minDistance + STEP_FALLBACK_PAST_M) {
      stepIndex = deriveStepProgress(route, index, alongMeters, stepIndex + 1);
      seenOutside = false;
      minDistance = Infinity;
    }
  }

  return { stepIndex, seenOutside, minDistance };
}
