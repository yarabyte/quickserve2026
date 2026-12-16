/**
 * Remaining distance and ETA.
 *
 * ETA = (remaining planned step durations, the current step pro-rated by the
 * distance still to cover) x speedRatio. speedRatio compares the time the
 * courier actually took over roughly the last 2 km with the time the backend
 * planned for the same stretch, so a slow day stretches the ETA.
 */
import type { RouteIndex } from "@/lib/nav/geometry";
import { getStepEnds, getStepStart } from "@/lib/nav/steps";
import type { NavRoute } from "@/lib/nav/types";

export const SPEED_RATIO_MIN = 0.6;
export const SPEED_RATIO_MAX = 1.8;
/** Length of the window the ratio is measured over. */
export const SPEED_WINDOW_M = 2000;
/** Below this much progress or planned time the ratio is too noisy: use 1. */
export const SPEED_MIN_WINDOW_M = 150;
export const SPEED_MIN_PLANNED_S = 15;

export type ProgressSample = { alongMeters: number; ts: number };

export function clampSpeedRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 1;
  return Math.min(SPEED_RATIO_MAX, Math.max(SPEED_RATIO_MIN, ratio));
}

export function remainingDistance(index: RouteIndex, alongMeters: number): number {
  return Math.max(0, index.totalMeters - alongMeters);
}

/** Planned seconds from the start of the route to `alongMeters` (steps interpolated linearly). */
export function plannedSecondsAt(route: NavRoute, index: RouteIndex, alongMeters: number): number {
  const along = Math.min(Math.max(alongMeters, 0), index.totalMeters);
  const steps = route.steps;
  if (steps.length === 0) {
    return index.totalMeters > 0 ? route.durationSeconds * (along / index.totalMeters) : 0;
  }
  const ends = getStepEnds(route, index);
  let seconds = 0;
  for (let i = 0; i < steps.length; i++) {
    const start = getStepStart(ends, i);
    if (along >= ends[i]) {
      seconds += steps[i].durationSeconds;
      continue;
    }
    const len = ends[i] - start;
    if (len > 0 && along > start) seconds += steps[i].durationSeconds * ((along - start) / len);
    break;
  }
  return seconds;
}

/**
 * Appends a sample and drops history older than the window, keeping one anchor
 * sample at or before the window start. Out-of-order timestamps are ignored.
 * Returns a new array.
 */
export function pushProgressSample(
  samples: readonly ProgressSample[],
  sample: ProgressSample,
  windowMeters = SPEED_WINDOW_M
): ProgressSample[] {
  const tail = samples[samples.length - 1];
  if (tail && sample.ts < tail.ts) return samples.slice();
  const next = [...samples, sample];
  const floor = sample.alongMeters - windowMeters;
  while (next.length > 2 && next[1].alongMeters <= floor) next.shift();
  return next;
}

/**
 * actualTime / plannedTime over the samples (oldest vs newest), clamped to
 * [0.6, 1.8]. Returns 1 until there is enough data.
 */
export function speedRatio(
  route: NavRoute,
  index: RouteIndex,
  samples: readonly ProgressSample[]
): number {
  if (samples.length < 2) return 1;
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (last.alongMeters - first.alongMeters < SPEED_MIN_WINDOW_M) return 1;
  const planned =
    plannedSecondsAt(route, index, last.alongMeters) - plannedSecondsAt(route, index, first.alongMeters);
  if (planned < SPEED_MIN_PLANNED_S) return 1;
  const actual = (last.ts - first.ts) / 1000;
  if (actual <= 0) return 1;
  return clampSpeedRatio(actual / planned);
}

/**
 * Seconds left: remaining step durations (current step pro-rated by the
 * fraction of its length still ahead) times `ratio` (clamped to [0.6, 1.8]).
 */
export function etaSeconds(
  route: NavRoute,
  index: RouteIndex,
  alongMeters: number,
  stepIndex: number,
  ratio = 1
): number {
  const r = clampSpeedRatio(ratio);
  const steps = route.steps;
  if (steps.length === 0) {
    const frac = index.totalMeters > 0 ? remainingDistance(index, alongMeters) / index.totalMeters : 0;
    return route.durationSeconds * Math.min(1, frac) * r;
  }
  const ends = getStepEnds(route, index);
  const cur = Math.min(Math.max(stepIndex, 0), steps.length - 1);
  const len = ends[cur] - getStepStart(ends, cur);
  const frac = len > 0 ? Math.min(1, Math.max(0, (ends[cur] - alongMeters) / len)) : 0;
  let seconds = steps[cur].durationSeconds * frac;
  for (let i = cur + 1; i < steps.length; i++) seconds += steps[i].durationSeconds;
  return seconds * r;
}
