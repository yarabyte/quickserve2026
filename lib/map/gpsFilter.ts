import { distanceMeters, type LatLng } from "@/lib/map/geo";

/** Reject fixes worse than this horizontal accuracy (meters). */
export const MAX_GPS_ACCURACY_M = 50;
/** Reject jumps that imply > this speed between successive accepted fixes. */
export const MAX_GPS_SPEED_MPS = 55;

export type GpsFix = LatLng & {
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  ts?: number;
};

/**
 * Returns true when the fix is usable for the map marker.
 * Does not mutate state — caller tracks last accepted fix for jump checks.
 */
export function isUsableGpsFix(
  fix: GpsFix,
  previous: GpsFix | null | undefined
): boolean {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return false;
  if (
    fix.accuracy != null &&
    Number.isFinite(fix.accuracy) &&
    fix.accuracy > MAX_GPS_ACCURACY_M
  ) {
    return false;
  }
  if (!previous) return true;
  const dtMs = Math.max(
    1,
    (fix.ts ?? Date.now()) - (previous.ts ?? Date.now() - 1000)
  );
  const meters = distanceMeters(previous, fix);
  const speed = meters / (dtMs / 1000);
  if (speed > MAX_GPS_SPEED_MPS && meters > 80) return false;
  return true;
}
