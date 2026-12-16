/**
 * Reroute rate limiting, as pure functions over an immutable state.
 *
 * - Only when off-route is confirmed.
 * - Wait `rerouteDelayMs(failures)` after the previous attempt: 10 s, then 20 s,
 *   then 40 s (cap) after 1, 2+ consecutive failures. The wait is measured from
 *   the end of the last attempt (its failure time) so a slow request cannot
 *   shorten it.
 * - At most 6 attempts in any 5 minute window.
 * - An attempt still awaiting its result blocks new ones, for up to 30 s.
 * - A success resets the failure streak (and so the backoff).
 *
 * Typical flow: `shouldReroute` -> `recordRerouteAttempt` -> request ->
 * `recordRerouteSuccess` or `recordRerouteFailure`.
 */

export const REROUTE_MIN_INTERVAL_MS = 10_000;
export const REROUTE_MAX_BACKOFF_MS = 40_000;
export const REROUTE_WINDOW_MS = 5 * 60_000;
export const REROUTE_MAX_ATTEMPTS = 6;
export const REROUTE_IN_FLIGHT_TIMEOUT_MS = 30_000;

export type RerouteState = Readonly<{
  offRouteConfirmed: boolean;
  /** Start time of each recent attempt (ms), oldest first. */
  attempts: readonly number[];
  /** Start of the last attempt, or its failure time once it has failed (ms). */
  lastAttemptAt: number | null;
  consecutiveFailures: number;
  inFlight: boolean;
}>;

export function createRerouteState(): RerouteState {
  return { offRouteConfirmed: false, attempts: [], lastAttemptAt: null, consecutiveFailures: 0, inFlight: false };
}

/** 10 s, 20 s, 40 s, 40 s... for 0, 1, 2, 3... consecutive failures. */
export function rerouteDelayMs(consecutiveFailures: number): number {
  const n = Math.max(0, Math.trunc(consecutiveFailures));
  return Math.min(REROUTE_MIN_INTERVAL_MS * 2 ** Math.min(n, 10), REROUTE_MAX_BACKOFF_MS);
}

/**
 * Feeds the detector's verdict in. When the courier is back on route the
 * failure streak is cleared (the next off-route episode starts fresh) but the
 * attempt history is kept for the 5 minute cap.
 */
export function setOffRouteConfirmed(state: RerouteState, confirmed: boolean): RerouteState {
  if (state.offRouteConfirmed === confirmed) return state;
  return confirmed
    ? { ...state, offRouteConfirmed: true }
    : { ...state, offRouteConfirmed: false, consecutiveFailures: 0, inFlight: false };
}

export function shouldReroute(state: RerouteState, now: number): boolean {
  if (!state.offRouteConfirmed) return false;
  const last = state.lastAttemptAt;
  if (state.inFlight && last !== null && now - last < REROUTE_IN_FLIGHT_TIMEOUT_MS) return false;
  const recent = state.attempts.filter((t) => now - t < REROUTE_WINDOW_MS);
  if (recent.length >= REROUTE_MAX_ATTEMPTS) return false;
  if (last !== null && now - last < rerouteDelayMs(state.consecutiveFailures)) return false;
  return true;
}

/** Call when a reroute request is sent. */
export function recordRerouteAttempt(state: RerouteState, now: number): RerouteState {
  const attempts = [...state.attempts.filter((t) => now - t < REROUTE_WINDOW_MS), now];
  return { ...state, attempts, lastAttemptAt: now, inFlight: true };
}

/** Call when the request succeeded and a new route is in use. Resets the backoff. */
export function recordRerouteSuccess(state: RerouteState): RerouteState {
  return { ...state, consecutiveFailures: 0, inFlight: false };
}

/** Call when the request failed (network, 5xx, no route). Extends the backoff. */
export function recordRerouteFailure(state: RerouteState, now: number): RerouteState {
  return {
    ...state,
    consecutiveFailures: state.consecutiveFailures + 1,
    inFlight: false,
    lastAttemptAt: now,
  };
}
