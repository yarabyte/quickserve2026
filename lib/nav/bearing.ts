/**
 * Compass-bearing helpers for camera/arrow rotation.
 */

/** Wraps any angle into [0, 360). Non-finite input yields 0. */
export function normalizeBearing(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/** Signed shortest rotation from `from` to `to`, in [-180, 180). */
export function shortestDelta(from: number, to: number): number {
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}

/**
 * Returns an angle equivalent to `next` (mod 360) that is the closest to `prev`
 * on the real line, so animating prev -> result never spins the long way round.
 * `unwrapBearing(359, 1) === 361`, `unwrapBearing(361, 359) === 359`.
 * Feed the previous *returned* value back in as `prev` to get a continuous series.
 * If `prev` is not finite the result is simply `normalizeBearing(next)`; if `next`
 * is not finite `prev` is kept.
 */
export function unwrapBearing(prev: number, next: number): number {
  if (!Number.isFinite(next)) return Number.isFinite(prev) ? prev : 0;
  if (!Number.isFinite(prev)) return normalizeBearing(next);
  return prev + shortestDelta(prev, next);
}
