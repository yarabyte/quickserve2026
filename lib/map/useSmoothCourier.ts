import { useEffect, useRef, useState } from "react";
import {
  bearingDeg,
  distanceMeters,
  easeInOut,
  lerpAngle,
  lerpLatLng,
  validHeading,
  type LatLng,
} from "@/lib/map/geo";
import { glideAlongRoute, planRouteGlide } from "@/lib/map/liveTrack";
import type { RouteIndex } from "@/lib/nav/geometry";
import type { SnapResult } from "@/lib/nav/snap";

export type CourierTarget = LatLng & { heading?: number; ts?: number };
export type SmoothCourier = { position: LatLng; heading: number };

const NOISE_M = 2;
const JUMP_M = 800;
const DEFAULT_INTERVAL_MS = 1800;
const MIN_DURATION_MS = 600;
const MAX_DURATION_MS = 3000;
const FRAME_MS = 33;
/** Time constant of the heading follow-up when the marker rides a route. */
const HEADING_TAU_MS = 180;

/**
 * Glides between successive courier fixes so the marker never teleports.
 * Animation length follows the observed gap between fixes, so lag does not accumulate.
 *
 * With a `route`, the marker rides the road (corners included) instead of
 * cutting straight between two fixes, and its heading follows the road.
 * Off the route, or without one, it falls back to the straight glide.
 */
export function useSmoothCourier(
  target: CourierTarget | null,
  route?: RouteIndex | null
) {
  const [state, setState] = useState<SmoothCourier | null>(null);
  const current = useRef<SmoothCourier | null>(null);
  const frame = useRef<number | null>(null);
  const lastTs = useRef(0);
  const lastArrival = useRef(0);
  const routeRef = useRef<RouteIndex | null>(null);
  routeRef.current = route ?? null;
  const hint = useRef<{ route: RouteIndex; end: SnapResult } | null>(null);

  const stop = () => {
    if (frame.current != null) cancelAnimationFrame(frame.current);
    frame.current = null;
  };

  const jump = (next: SmoothCourier) => {
    stop();
    current.current = next;
    setState(next);
  };

  useEffect(() => stop, []);

  const lat = target?.lat;
  const lng = target?.lng;
  const heading = target?.heading;
  const ts = target?.ts;

  useEffect(() => {
    if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      stop();
      current.current = null;
      lastTs.current = 0;
      lastArrival.current = 0;
      hint.current = null;
      setState(null);
      return;
    }
    if (ts && lastTs.current && ts < lastTs.current) return;
    if (ts) lastTs.current = ts;

    const now = Date.now();
    const interval = lastArrival.current ? now - lastArrival.current : DEFAULT_INTERVAL_MS;
    lastArrival.current = now;

    const next = { lat, lng };
    const from = current.current;
    if (!from) {
      jump({ position: next, heading: validHeading(heading) ? heading : 0 });
      return;
    }

    const meters = distanceMeters(from.position, next);
    if (meters < NOISE_M) return;
    const toHeading = validHeading(heading) ? heading : bearingDeg(from.position, next);
    if (meters > JUMP_M) {
      jump({ position: next, heading: toHeading });
      return;
    }

    stop();
    const duration = Math.min(
      MAX_DURATION_MS,
      Math.max(MIN_DURATION_MS, interval * 0.9)
    );
    const index = routeRef.current;
    const previousHint = index && hint.current?.route === index ? hint.current.end : null;
    const plan = index ? planRouteGlide(index, from.position, next, previousHint) : null;
    hint.current = index && plan ? { route: index, end: plan.end } : null;

    const start = now;
    let lastEmit = 0;
    let lastFrame = 0;
    const step = () => {
      const elapsed = Date.now() - start;
      const t = Math.min(1, elapsed / duration);
      const eased = easeInOut(t);
      let value: SmoothCourier;
      if (plan && index) {
        const glide = glideAlongRoute(index, plan.fromAlong, plan.toAlong, eased);
        const previous = current.current ?? from;
        const dt = lastFrame ? elapsed - lastFrame : FRAME_MS;
        const follow = 1 - Math.exp(-dt / HEADING_TAU_MS);
        value = {
          // The start offset is absorbed as the marker settles onto the road.
          position: {
            lat: glide.position.lat + plan.offset.lat * (1 - eased),
            lng: glide.position.lng + plan.offset.lng * (1 - eased),
          },
          heading: lerpAngle(previous.heading, glide.bearingDeg, follow),
        };
      } else {
        value = {
          position: lerpLatLng(from.position, next, eased),
          heading: lerpAngle(from.heading, toHeading, eased),
        };
      }
      lastFrame = elapsed;
      current.current = value;
      if (t >= 1 || elapsed - lastEmit >= FRAME_MS) {
        lastEmit = elapsed;
        setState(value);
      }
      frame.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    frame.current = requestAnimationFrame(step);
  }, [lat, lng, heading, ts]);

  return state;
}
