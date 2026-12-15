/**
 * 2-D GPS smoothing filter (constant-velocity Kalman) working in local metres.
 *
 * - State per axis: position and velocity. East and north share the same
 *   dynamics and noise, so one 2x2 covariance serves both.
 * - Measurement noise R = max(accuracy, 3 m)^2 (10 m is assumed when the fix has
 *   no accuracy).
 * - Process noise: acceleration of ~3 m/s^2 (white noise), the manoeuvring
 *   envelope of a scooter.
 * - Fixes whose timestamp goes backwards are dropped and leave the state untouched.
 * - A gap of more than 10 s resets the filter (velocity back to 0) at the new fix.
 *
 * Timestamps are milliseconds (e.g. `Date.now()` or `location.timestamp`).
 */
import type { LatLng } from "@/lib/map/geo";
import { createProjection, toLatLng, toXY, type Projection } from "@/lib/nav/geometry";

export const GPS_MIN_MEASUREMENT_SIGMA_M = 3;
export const GPS_DEFAULT_ACCURACY_M = 10;
export const GPS_PROCESS_ACCEL_MPS2 = 3;
export const GPS_GAP_RESET_S = 10;
/** Prior on velocity right after (re)initialising: sigma ~ 10 m/s. */
const INITIAL_VELOCITY_VARIANCE = 100;

export type GpsSample = {
  lat: number;
  lng: number;
  accuracy?: number | null;
  /** Timestamp in milliseconds. */
  ts: number;
};

export type GpsFilter = {
  /** Feeds one fix; returns the smoothed position (the previous estimate if the fix was dropped). */
  update(sample: GpsSample): LatLng;
  /** Forgets everything; the next fix re-initialises the filter. */
  reset(): void;
  /** Estimated speed in m/s, or null before the first fix. */
  speedMps(): number | null;
};

export function measurementVariance(accuracy?: number | null): number {
  const acc =
    typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0
      ? accuracy
      : GPS_DEFAULT_ACCURACY_M;
  const sigma = Math.max(acc, GPS_MIN_MEASUREMENT_SIGMA_M);
  return sigma * sigma;
}

export function createGpsFilter(): GpsFilter {
  let proj: Projection | null = null;
  let lastTs = 0;
  // State (metres, m/s) in the local plane anchored at the last (re)initialisation.
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  // Shared covariance [[p00, p01], [p01, p11]].
  let p00 = 0;
  let p01 = 0;
  let p11 = 0;

  const q = GPS_PROCESS_ACCEL_MPS2 * GPS_PROCESS_ACCEL_MPS2;

  const init = (s: GpsSample) => {
    proj = createProjection({ lat: s.lat, lng: s.lng });
    x = y = vx = vy = 0;
    p00 = measurementVariance(s.accuracy);
    p01 = 0;
    p11 = INITIAL_VELOCITY_VARIANCE;
    lastTs = s.ts;
  };

  const estimate = (): LatLng => toLatLng(proj as Projection, { x, y });

  return {
    update(s) {
      if (!Number.isFinite(s.lat) || !Number.isFinite(s.lng) || !Number.isFinite(s.ts)) {
        return proj ? estimate() : { lat: s.lat, lng: s.lng };
      }
      if (!proj) {
        init(s);
        return estimate();
      }
      if (s.ts < lastTs) return estimate();

      const dt = (s.ts - lastTs) / 1000;
      if (dt > GPS_GAP_RESET_S) {
        init(s);
        return estimate();
      }

      // Predict.
      if (dt > 0) {
        x += vx * dt;
        y += vy * dt;
        const dt2 = dt * dt;
        p00 = p00 + 2 * dt * p01 + dt2 * p11 + (q * dt2 * dt2) / 4;
        p01 = p01 + dt * p11 + (q * dt2 * dt) / 2;
        p11 = p11 + q * dt2;
      }

      // Update with a position measurement (H = [1 0]).
      const z = toXY(proj, s);
      const sInnov = p00 + measurementVariance(s.accuracy);
      const k0 = p00 / sInnov;
      const k1 = p01 / sInnov;
      const ix = z.x - x;
      const iy = z.y - y;
      x += k0 * ix;
      y += k0 * iy;
      vx += k1 * ix;
      vy += k1 * iy;
      p11 = p11 - k1 * p01;
      p01 = (1 - k0) * p01;
      p00 = (1 - k0) * p00;

      lastTs = s.ts;
      return estimate();
    },
    reset() {
      proj = null;
      lastTs = 0;
    },
    speedMps() {
      return proj ? Math.hypot(vx, vy) : null;
    },
  };
}
