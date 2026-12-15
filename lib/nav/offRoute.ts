/**
 * Off-route detector, written as a pure state machine:
 * `state = nextOffRouteState(state, sample)` once per fix.
 *
 * Rules
 * - A fix whose accuracy is worse than `OFF_ROUTE_MAX_ACCURACY_M` (30 m) is
 *   ignored by the trigger: it neither adds nor resets strikes.
 * - Trigger: cross-track > max(35 m, 2 x accuracy) for 3 consecutive usable
 *   fixes, or cross-track > 80 m on a single usable fix.
 * - A usable fix back inside the trigger threshold resets the strike count.
 * - Clear: cross-track < 20 m for 2 consecutive fixes. Clearing deliberately
 *   does not filter by accuracy, so a courier with weak GPS cannot get stuck
 *   in the off-route state after rejoining the road.
 */

export const OFF_ROUTE_MAX_ACCURACY_M = 30;
export const OFF_ROUTE_MIN_DISTANCE_M = 35;
export const OFF_ROUTE_ACCURACY_FACTOR = 2;
export const OFF_ROUTE_IMMEDIATE_M = 80;
export const OFF_ROUTE_STRIKES = 3;
export const OFF_ROUTE_CLEAR_DISTANCE_M = 20;
export const OFF_ROUTE_CLEAR_FIXES = 2;

export type OffRouteState = Readonly<{
  offRoute: boolean;
  /** Consecutive usable fixes beyond the trigger distance (only while on route). */
  strikes: number;
  /** Consecutive fixes inside the clear distance (only while off route). */
  clears: number;
}>;

export type OffRouteSample = {
  crossTrackMeters: number;
  /** Horizontal accuracy of the fix in metres. Missing/invalid is treated as 0 (usable). */
  accuracy?: number | null;
};

export function createOffRouteState(): OffRouteState {
  return { offRoute: false, strikes: 0, clears: 0 };
}

/** Whether the fix may take part in triggering off-route. */
export function isUsableForOffRoute(accuracy?: number | null): boolean {
  return !(typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > OFF_ROUTE_MAX_ACCURACY_M);
}

export function offRouteThreshold(accuracy?: number | null): number {
  const acc = typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 0;
  return Math.max(OFF_ROUTE_MIN_DISTANCE_M, OFF_ROUTE_ACCURACY_FACTOR * acc);
}

export function nextOffRouteState(state: OffRouteState, sample: OffRouteSample): OffRouteState {
  const cross = sample.crossTrackMeters;
  if (!Number.isFinite(cross)) return state;

  if (state.offRoute) {
    if (cross < OFF_ROUTE_CLEAR_DISTANCE_M) {
      const clears = state.clears + 1;
      return clears >= OFF_ROUTE_CLEAR_FIXES
        ? createOffRouteState()
        : { offRoute: true, strikes: 0, clears };
    }
    return state.clears === 0 ? state : { offRoute: true, strikes: 0, clears: 0 };
  }

  if (!isUsableForOffRoute(sample.accuracy)) return state;

  if (cross > OFF_ROUTE_IMMEDIATE_M) return { offRoute: true, strikes: state.strikes + 1, clears: 0 };
  if (cross > offRouteThreshold(sample.accuracy)) {
    const strikes = state.strikes + 1;
    return strikes >= OFF_ROUTE_STRIKES
      ? { offRoute: true, strikes, clears: 0 }
      : { offRoute: false, strikes, clears: 0 };
  }
  return state.strikes === 0 ? state : createOffRouteState();
}
